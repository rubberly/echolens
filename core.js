// Sightline core logic: no DOM, no browser APIs, so it can be unit-tested in Node.

export const DEFAULT_SETTINGS = {
  names: [],               // words that trigger a "someone said your name" alert
  textSize: 30,            // caption font size in px
  boldText: false,         // heavier caption text, easier for some people to read
  theme: 'dark',           // dark (ink) | light (paper) | contrast
  language: 'en-US',
  captions: true,
  soundTags: true,         // write sounds into the captions the way TV captions do: [laughter]
  soundAlerts: true,
  vibrate: true,
  flash: true,
  torch: false,            // also blink the camera light (Android Chrome only)
  loudAlarm: false,        // for partial hearing: the phone also plays a loud low alarm on urgent alerts
  alertChime: false,       // for partial hearing: a soft low chime on the other alerts (doorbell, your name...)
  moods: true,             // a small face beside lines that sound happy, upset or joking
  pace: true,              // the talking-speed bar
  autoMusic: true,         // music playing for a few seconds opens Feel the music
  ambient: true,           // background music or other voices, shown along the top of the captions
  rooms: {},               // home map: your own room for a kind of sound, e.g. { water: 'Bathroom' }
  wakeAt: '',              // night guard's wake-up alarm, 'HH:MM', or '' for none
  strobeAlarm: '',         // has a smoke alarm with a strobe light or bed shaker: 'yes' | 'no' | '' (not asked yet)
  hearing: '',             // how you hear, from setup: 'deaf' | 'hoh' (hard of hearing) | '' (not asked yet)
  keepAwake: true,
  saveHistory: false,      // off by default: nothing is kept unless the user asks
  showUnsure: true,        // mark lines the recognizer was unsure about
  plainEnglish: false,     // explain idioms and hard words (for people whose first language is sign language)
  show911: true,           // "Text 911" on urgent alerts
  showCard: '',
  voiceFeel: false,        // tap for each word, soft or strong by how loud people talk (off: it's a lot of buzzing)
  voiceTone: true,         // mark lines said loudly or quietly
  voices: true,            // tell voices apart (Voice A, Voice B...) in group conversations
  notify: false,           // also show alerts as notifications (a connected watch buzzes)
  direction: true,         // with 2 or 4 microphones (Sightline glasses): show where sounds come from
  swapSides: false,        // if the microphones are plugged in the other way round
  helpName: '',            // someone to text when an urgent alert goes off (kept on this phone only)
  helpNumber: '',
  feelStyle: 'taps',       // taps: one tap per word | voice: buzz the whole time their voice hums
  engine: 'phone',         // phone: private captions (Whisper on the phone, the default since Dec 27) | browser: online speech service, only if you pick it
  onlineOk: false,         // you picked online captions yourself (audio then goes to Google or Apple)
  asrSize: 'auto',         // private captions model: auto (base with a graphics card, else tiny) | base (more accurate) | tiny (faster)
  myName: '',              // your name on linked phones
  translateTo: '',         // show captions in this language too ('' = off); translated on the device
  uiLang: '',              // the app's own screens: '' = the phone's language, 'en' or 'es'
  myWords: [],             // words to know: names and class words the captions should spell right
  myFixes: [],             // fixes it learned from you: { from: 'fizz ed', to: 'phys ed', n: 2 }
  alertTypes: {
    alarm: true, siren: true, glass: true, doorbell: true, baby: true,
    name: true, phone: true, dog: true, water: false, speech: false, loud: true,
  },
  onboarded: false,
};

// Sound alerts. labels are YAMNet / AudioSet class names; icon names a <symbol> in index.html.
// Every kind has its own vibration, so you can learn them without looking:
// alarm = long and repeating, door = two knocks, your name = quick taps.
export const SOUND_TYPES = {
  alarm:    { title: 'Alarm', detail: 'Smoke alarm, fire alarm or alarm clock', icon: 'i-alarm', level: 'urgent', tag: 'alarm',
              vibrate: [700, 200, 700, 200, 700, 200, 700],
              labels: ['Smoke detector, smoke alarm', 'Fire alarm', 'Alarm', 'Alarm clock', 'Buzzer'] },
  siren:    { title: 'Siren or horn', detail: 'Emergency vehicle or a car horn', icon: 'i-siren', level: 'urgent', tag: 'siren',
              vibrate: [350, 120, 350, 120, 350, 120, 350, 120, 350],
              labels: ['Siren', 'Civil defense siren', 'Police car (siren)', 'Ambulance (siren)',
                       'Fire engine, fire truck (siren)', 'Emergency vehicle', 'Vehicle horn, car horn, honking',
                       'Air horn, truck horn'] },
  glass:    { title: 'Glass breaking', detail: 'Something shattered nearby', icon: 'i-glass', level: 'urgent', tag: 'glass breaking',
              vibrate: [90, 60, 90, 60, 90, 60, 700],
              labels: ['Shatter', 'Glass', 'Breaking'] },
  doorbell: { title: 'Someone at the door', detail: 'Doorbell or knocking', icon: 'i-door', level: 'attention', tag: 'door',
              vibrate: [220, 140, 220],
              labels: ['Doorbell', 'Ding-dong', 'Knock'] },
  baby:     { title: 'Baby crying', detail: 'A baby is crying', icon: 'i-baby', level: 'attention', tag: 'baby crying',
              vibrate: [150, 100, 150, 100, 150, 100, 150],
              labels: ['Baby cry, infant cry'] },
  name:     { title: 'Your name', detail: 'Someone said your name', icon: 'i-name', level: 'attention', tag: '',
              vibrate: [70, 70, 70, 70, 70],
              labels: [] },
  phone:    { title: 'Phone ringing', detail: 'A phone or ringtone', icon: 'i-phone', level: 'attention', tag: 'phone ringing',
              vibrate: [500, 250, 500],
              labels: ['Telephone bell ringing', 'Ringtone', 'Telephone'] },
  dog:      { title: 'Dog barking', detail: 'A dog nearby', icon: 'i-dog', level: 'info', tag: 'dog barking',
              vibrate: [120, 80, 120],
              labels: ['Dog', 'Bark', 'Howl', 'Bow-wow'] },
  water:    { title: 'Water running', detail: 'A tap or sink is running', icon: 'i-water', level: 'info', tag: 'water running',
              vibrate: [400],
              labels: ['Water tap, faucet', 'Sink (filling or washing)'] },
  loud:     { title: 'Loud noise', detail: 'A sudden loud sound nearby', icon: 'i-loud', level: 'attention', tag: 'loud noise',
              vibrate: [250, 100, 250],
              labels: [] },
  speech:   { title: 'Someone is talking', detail: 'Speech nearby, while captions are off', icon: 'i-speech', level: 'info', tag: '',
              vibrate: [60],
              labels: ['Speech', 'Conversation', 'Narration, monologue'] },
};

// Sounds that don't need an alert but help you follow what's going on.
// They are written into the captions in brackets, the way TV captions do.
export const AMBIENT = {
  laughter:   { tag: 'laughter', labels: ['Laughter', 'Giggle', 'Chuckle, chortle', 'Belly laugh', 'Snicker', 'Baby laughter'] },
  applause:   { tag: 'applause', labels: ['Applause', 'Clapping', 'Cheering'] },
  music:      { tag: 'music', labels: ['Music'], cooldownMs: 60000, minScore: 0.55 },
  singing:    { tag: 'singing', labels: ['Singing', 'Choir'] },
  shouting:   { tag: 'shouting', labels: ['Shout', 'Yell', 'Bellow', 'Children shouting'] },
  screaming:  { tag: 'screaming', labels: ['Screaming'] },
  whispering: { tag: 'whispering', labels: ['Whispering'] },
  crying:     { tag: 'crying', labels: ['Crying, sobbing', 'Wail, moan'] },
  coughing:   { tag: 'coughing', labels: ['Cough'], cooldownMs: 20000 },
};

const SPEECH_LABELS = new Set(['speech', 'conversation', 'narration, monologue', 'male speech, man speaking',
  'female speech, woman speaking', 'child speech, kid speaking']);

export const LEVELS = {
  urgent:    { minScore: 0.25, cooldownMs: 6000 },
  attention: { minScore: 0.35, cooldownMs: 8000 },
  info:      { minScore: 0.45, cooldownMs: 15000 },
};

// A pause this long between sentences starts a new block, which often means someone else is talking.
export const TURN_GAP_MS = 2500;

const LABEL_TO_TYPE = new Map();
for (const [type, def] of Object.entries(SOUND_TYPES)) {
  for (const l of def.labels) LABEL_TO_TYPE.set(l.toLowerCase(), type);
}
const LABEL_TO_AMBIENT = new Map();
for (const [k, def] of Object.entries(AMBIENT)) {
  for (const l of def.labels) LABEL_TO_AMBIENT.set(l.toLowerCase(), k);
}

// How someone sounds, from their words (and laughter just before): 'happy', 'upset', 'joking' or ''.
// A simple guess from the words, so the app says "sounds", never "is".
const MOOD_UPSET = /\b(are you kidding me|stop it|shut up|i hate|hate it|hate you|so angry|i'?m angry|i'?m mad|mad at|furious|leave me alone|what is wrong with you|ugh|that'?s not fair|go away)\b/i;
const MOOD_JOKE = /\b(ha(ha)+|he(he)+|lol|lmao|just kidding|jk|kidding|joking)\b/i;
const MOOD_HAPPY = /\b(yay|awesome|amazing|great job|so happy|love it|love you|congrat\w*|happy birthday|thank you so much|wonderful|perfect|woo+hoo+|so excited|best day)\b/i;
// ---------- Ambient sound: background noise shown on screen ----------
// Each kind lists the sound AI's class names that count as it. Add a kind here to show a new one
// (the screen picks its picture from the kind's id). Safety sounds (sirens, horns, alarms) are never
// ambient: they stay alerts.
export const AMBIENT_TYPES = {
  music: { label: 'Music', icon: 'note', warn: 'Music may be affecting captions. Move the phone closer.',
    classes: ['music', 'musical instrument', 'singing', 'pop music', 'background music', 'song', 'guitar', 'piano', 'drum', 'rock music', 'hip hop music', 'electronic music', 'choir'] },
  chatter: { label: 'Other voices', icon: 'bubble', warn: 'Other voices may be affecting captions. Move the phone closer.',
    classes: ['hubbub, speech noise, speech babble', 'crowd', 'chatter', 'babbling'] },
};
const AMBIENT_NEVER = new Set(['siren', 'civil defense siren', 'police car (siren)', 'ambulance (siren)', 'fire engine, fire truck (siren)', 'vehicle horn, car horn, honking', 'smoke detector, smoke alarm', 'fire alarm', 'alarm', 'alarm clock', 'buzzer']);

// Every half second: which background sound is strongest, and how strong (0..1), smoothed so it
// doesn't flicker. shown turns on above 0.2 and off below 0.1 (a gap, so it doesn't blink).
export class AmbientMeter {
  constructor({ types = AMBIENT_TYPES, rise = 0.35, fall = 0.12 } = {}) {
    this.types = types; this.rise = rise; this.fall = fall;
    this.levels = Object.fromEntries(Object.keys(types).map(k => [k, 0]));
    this.kind = null; this.level = 0; this.shown = false;
  }
  push(categories) {
    const raw = Object.fromEntries(Object.keys(this.types).map(k => [k, 0]));
    let safety = 0;
    for (const c of categories || []) {
      const name = String(c.categoryName || c.name || '').toLowerCase();
      if (AMBIENT_NEVER.has(name)) { safety = Math.max(safety, c.score); continue; }
      for (const [k, t] of Object.entries(this.types)) if (t.classes.includes(name)) raw[k] = Math.max(raw[k], c.score);
    }
    for (const k of Object.keys(raw)) {
      const v = safety >= 0.3 ? 0 : clamp(raw[k] / 0.6, 0, 1); // an alarm is never "background"
      const cur = this.levels[k];
      this.levels[k] = cur + (v - cur) * (v > cur ? this.rise : this.fall);
    }
    // the strongest one; the one already shown keeps its place unless another is clearly stronger
    let best = null;
    for (const k of Object.keys(this.levels)) if (!best || this.levels[k] > this.levels[best]) best = k;
    if (this.kind && best !== this.kind && this.levels[best] < this.levels[this.kind] + 0.15) best = this.kind;
    this.kind = best;
    this.level = this.levels[best] || 0;
    this.shown = this.shown ? this.level >= 0.1 : this.level >= 0.2;
    return { kind: this.shown ? this.kind : null, level: this.shown ? this.level : 0 };
  }
  reset() { for (const k of Object.keys(this.levels)) this.levels[k] = 0; this.kind = null; this.level = 0; this.shown = false; }
}
// Is the background sound likely to hurt the captions? Loud, while someone talks or lines are unsure.
export function ambientAffecting(level, { talking = false, unsure = false } = {}) {
  return level >= 0.55 && (talking || unsure);
}

export function moodOf(text, laughNear = false) {
  const t = String(text || '');
  if (MOOD_UPSET.test(t)) return 'upset';
  if (MOOD_JOKE.test(t)) return 'joking';
  if (MOOD_HAPPY.test(t)) return 'happy';
  return laughNear ? 'joking' : ''; // laughing right before a plain line: probably joking
}

// Talking speed, from when words arrived: events = [{ at, n }] (n words at time at, in ms).
// Returns { wpm, label: 'slow' | 'normal' | 'fast' | 'paused' | '' }.
export function paceOf(events, now) {
  const recent = events.filter(e => now - e.at < 15000);
  const last = events.length ? events[events.length - 1].at : -Infinity;
  if (!recent.length || now - last > 3500) return { wpm: 0, label: now - last < 60000 ? 'paused' : '' };
  const words = recent.reduce((s, e) => s + e.n, 0);
  const span = Math.max(6000, now - recent[0].at + 1500);
  const wpm = Math.round(words * 60000 / span);
  return { wpm, label: wpm < 100 ? 'slow' : wpm > 180 ? 'fast' : 'normal' };
}

// Home map: the room each kind of sound usually comes from (you can change it).
export const ROOMS = ['Outside', 'Front door', 'Living room', 'Kitchen', 'Hallway', 'Bedroom', "Baby's room", 'Bathroom'];
export const DEFAULT_ROOMS = { doorbell: 'Front door', alarm: 'Hallway', siren: 'Outside', glass: 'Living room', baby: "Baby's room", phone: 'Living room', dog: 'Outside', water: 'Kitchen', loud: 'Living room' };

// Feel the music: finds the beat in the low end (kick drum, bass) of the microphone sound.
// push() takes one block of samples and the time in ms, and returns 0, or the beat's strength from 0.3 to 1.
// Finds beats in music. It listens to the low (bass drum), middle (snare, voices) and high (hi-hat) sound
// separately and taps when any of them suddenly gets louder than it just was. Phone and laptop speakers play
// almost no bass, and music across a room is quiet, so it doesn't rely on bass or on a fixed loudness:
// a beat is a jump that stands out from the last two seconds of this music.
export class BeatDetector {
  constructor() { this.l1 = 0; this.l2 = 0; this.prev = null; this.flux = []; this.last = -1e9; this.beats = []; this.acc = null; }
  push(block, rate, t) {
    const a1 = 1 - Math.exp(-2 * Math.PI * 150 / rate), a2 = 1 - Math.exp(-2 * Math.PI * 1800 / rate);
    let l1 = this.l1, l2 = this.l2, eL = 0, eM = 0, eH = 0;
    for (let i = 0; i < block.length; i++) {
      const x = block[i];
      l1 += a1 * (x - l1); l2 += a2 * (x - l2);
      eL += l1 * l1; eM += (l2 - l1) * (l2 - l1); eH += (x - l2) * (x - l2);
    }
    this.l1 = l1; this.l2 = l2;
    // judged in moments of at least 40 ms, whatever size the sound blocks come in
    const acc = this.acc || (this.acc = { eL: 0, eM: 0, eH: 0, n: 0 });
    acc.eL += eL; acc.eM += eM; acc.eH += eH; acc.n += block.length;
    if (acc.n < rate * 0.04) return 0;
    ({ eL, eM, eH } = acc); const n = acc.n; this.acc = null;
    const rL = Math.sqrt(eL / n), rM = Math.sqrt(eM / n), rH = Math.sqrt(eH / n);
    const total = Math.sqrt((eL + eM + eH) / n);
    // loudness in each band on a log scale; a beat is a rise from the previous moment, low sounds count most
    const L = [Math.log(rL + 3e-4), Math.log(rM + 3e-4), Math.log(rH + 3e-4)];
    // compared with the louder of the last two moments, so noise that flickers up and down isn't a beat
    const q = this.prev || [], p = q.length ? [0, 1, 2].map(b => Math.max(...q.map(r => r[b]))) : null;
    q.push(L); if (q.length > 2) q.shift(); this.prev = q;
    if (!p) return 0;
    const f = 1.0 * Math.max(0, L[0] - p[0]) + 0.8 * Math.max(0, L[1] - p[1]) + 0.5 * Math.max(0, L[2] - p[2]);
    const h = this.flux;
    h.push({ t, f });
    while (h.length && t - h[0].t > 2000) h.shift();
    if (h.length < 6) return 0;
    let m = 0; for (const x of h) m += x.f; m /= h.length;
    let v = 0; for (const x of h) v += (x.f - m) * (x.f - m); const sd = Math.sqrt(v / h.length);
    const thr = Math.max(0.4, Math.min(1, m + 2 * sd)); // a jump to more than 2.7 times as loud always counts
    if (total < 0.0015 || f < thr || t - this.last < 240) return 0;
    this.last = t;
    this.beats.push(t); if (this.beats.length > 9) this.beats.shift();
    return Math.min(1, 0.35 + (f - thr) / 1.5);
  }
  // beats a minute, from the middle gap of the last few beats (0 until there are enough)
  get bpm() {
    const b = this.beats;
    if (b.length < 4) return 0;
    const gaps = b.slice(1).map((x, i) => x - b[i]).sort((x, y) => x - y);
    return Math.round(60000 / gaps[gaps.length >> 1]);
  }
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

export function mergeSettings(saved) {
  const src = saved && typeof saved === 'object' ? saved : {};
  const s = { ...DEFAULT_SETTINGS, ...src };
  s.alertTypes = { ...DEFAULT_SETTINGS.alertTypes, ...(src.alertTypes && typeof src.alertTypes === 'object' ? src.alertTypes : {}) };
  s.names = Array.isArray(s.names) ? s.names.filter(n => typeof n === 'string' && n.trim()).map(n => n.trim()) : [];
  s.textSize = clamp(Number(s.textSize) || DEFAULT_SETTINGS.textSize, 18, 72);
  if (!['dark', 'light', 'contrast'].includes(s.theme)) s.theme = 'dark';
  if (typeof s.showCard !== 'string') s.showCard = '';
  if (!['taps', 'voice'].includes(s.feelStyle)) s.feelStyle = 'taps';
  if (typeof s.helpName !== 'string') s.helpName = '';
  if (typeof s.helpNumber !== 'string') s.helpNumber = '';
  if (!['browser', 'phone'].includes(s.engine)) s.engine = 'phone';
  // Dec 27: audio stays on the phone unless you choose otherwise. Before, online captions were the default, so a
  // saved 'browser' that you never picked yourself becomes private captions.
  if (s.engine === 'browser' && s.onlineOk !== true) s.engine = 'phone';
  if (typeof s.myName !== 'string') s.myName = '';
  if (!s.rooms || typeof s.rooms !== 'object' || Array.isArray(s.rooms)) s.rooms = {};
  return s;
}

export function parseNames(text) {
  return String(text || '')
    .split(/[,\n]/)
    .map(n => n.trim())
    .filter(Boolean)
    .slice(0, 8);
}

export function normalize(word) {
  return String(word).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9']/g, '');
}

export function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
export 
function wordMatches(word, part) {
  const w = word.replace(/'s$/, '');
  if (w === part) return true;
  // Speech recognizers often misspell names, so names of 5+ letters allow one wrong letter.
  return part.length >= 5 && Math.abs(w.length - part.length) <= 1 && editDistance(w, part) <= 1;
}

// Returns the name that was heard in `text`, or null.
export function findName(text, names) {
  const words = String(text || '').split(/\s+/).map(normalize).filter(Boolean);
  for (const raw of names || []) {
    const parts = String(raw).split(/\s+/).map(normalize).filter(Boolean);
    if (!parts.length) continue;
    for (let i = 0; i + parts.length <= words.length; i++) {
      if (parts.every((p, k) => wordMatches(words[i + k], p))) return raw;
    }
  }
  return null;
}

// Splits text into pieces so the UI can highlight single-word names without innerHTML.
export function highlightParts(text, names) {
  const tokens = String(text).split(/(\s+)/);
  const singles = (names || []).filter(n => !/\s/.test(n.trim()));
  return tokens.filter(t => t !== '').map(t => ({ text: t, name: !!(t.trim() && findName(t, singles)) }));
}

// Decides which sound alerts to raise from classifier output.
// Needs the same type in 2 of the last 3 frames, so one odd frame doesn't buzz you.
const LONG_SOUNDS = new Set(['alarm', 'siren', 'phone']);
export class SoundAlerter {
  constructor({ now = () => Date.now(), levels = LEVELS } = {}) {
    this.levels = levels; // the training lab passes its own thresholds
    this.now = now;
    this.history = [];
    this.lastFired = {};
  }

  // categories: [{ categoryName, score }], enabled: { alarm: true, ... }
  push(categories, enabled) {
    // The sound AI often splits one sound over several names (a phone: "Telephone" 0.24 and "Ringtone" 0.11),
    // so a type's score is the names added up. Tested on 64 made-up alarms, sirens, phones and doorbells,
    // loud and quiet: 4 more caught, and no new false alerts on 46 clips of talking, TV and household noise.
    const sums = {};
    for (const c of categories || []) {
      const type = LABEL_TO_TYPE.get(String(c.categoryName).toLowerCase());
      if (!type || !enabled || !enabled[type]) continue;
      sums[type] = Math.min(1, (sums[type] || 0) + c.score);
    }
    const frame = {};
    for (const [type, v] of Object.entries(sums)) frame[type] = v;
    this.history.push(frame);
    if (this.history.length > 6) this.history.shift();

    const fired = [];
    for (const type of Object.keys(frame)) {
      const min = this.levels[SOUND_TYPES[type].level].minScore;
      // 2 of the last 3 moments clearly, or (for sounds that keep going: alarms, sirens, phones)
      // 4 of the last 6 moments at half the score
      const hits = this.history.slice(-3).filter(f => (f[type] || 0) >= min).length;
      const long = LONG_SOUNDS.has(type) && this.history.length >= 6 && this.history.filter(f => (f[type] || 0) >= min / 2).length >= 4;
      if (hits < 2 && !long) continue;
      if (this.fire(type)) fired.push({ type, score: frame[type] });
    }
    const order = { urgent: 0, attention: 1, info: 2 };
    fired.sort((a, b) => order[SOUND_TYPES[a.type].level] - order[SOUND_TYPES[b.type].level] || b.score - a.score);
    return fired;
  }

  // True if an alert of this type may fire now (its cooldown has passed); records the time.
  fire(type) {
    const t = this.now();
    const cd = this.levels[SOUND_TYPES[type].level].cooldownMs;
    if (this.lastFired[type] !== undefined && t - this.lastFired[type] < cd) return false;
    this.lastFired[type] = t;
    return true;
  }

  reset() { this.history = []; }
}

// Writes ambient sounds into the captions. Same 2-of-3-frames rule as alerts, so it isn't jumpy.
export class Tagger {
  constructor({ now = () => Date.now() } = {}) { this.now = now; this.history = []; this.last = {}; }
  push(categories) {
    const frame = {};
    for (const c of categories || []) {
      const k = LABEL_TO_AMBIENT.get(String(c.categoryName).toLowerCase());
      if (k && c.score >= (AMBIENT[k].minScore || 0.4)) frame[k] = true;
    }
    this.history.push(frame);
    if (this.history.length > 3) this.history.shift();
    const out = [];
    const t = this.now();
    for (const k of Object.keys(frame)) {
      if (this.history.filter(f => f[k]).length < 2) continue;
      const cd = AMBIENT[k].cooldownMs || 12000;
      if (this.last[k] !== undefined && t - this.last[k] < cd) continue;
      this.last[k] = t;
      out.push(AMBIENT[k].tag);
    }
    return out;
  }
  reset() { this.history = []; }
}

// How sure the sound model is that someone is talking (0..1).
export function speechScore(categories) {
  let best = 0;
  for (const c of categories || []) {
    if (SPEECH_LABELS.has(String(c.categoryName).toLowerCase())) best = Math.max(best, c.score);
  }
  return best;
}

// Notices when someone is clearly talking but no caption words arrive,
// so the app can say "move closer" instead of leaving you guessing.
export class UnclearWatch {
  constructor({ now = () => Date.now(), quietMs = 4000, repeatMs = 25000 } = {}) {
    this.now = now; this.quietMs = quietMs; this.repeatMs = repeatMs;
    this.lastWords = now(); this.talking = 0; this.lastShown = -Infinity;
  }
  words() { this.lastWords = this.now(); this.talking = 0; }
  // score: speechScore of the latest audio frame. Returns true when the hint should show.
  push(score) {
    const t = this.now();
    this.talking = score >= 0.5 ? this.talking + 1 : 0;
    if (this.talking >= 4 && t - this.lastWords > this.quietMs && t - this.lastShown > this.repeatMs) {
      this.lastShown = t;
      return true;
    }
    return false;
  }
}

// How long each tap is when you feel someone talk: soft for quiet words, strong for loud ones.
export const VOICE_TAP_MS = { quiet: 12, normal: 28, loud: 60 };

// Turns a voice into taps: one tap as each word or syllable starts, its strength set by how loud
// it is compared with how this conversation usually sounds. Also remembers how each line was said.
export class VoiceFeel {
  constructor({ now = () => Date.now(), minGapMs = 140 } = {}) {
    this.now = now; this.minGapMs = minGapMs;
    this.floor = 0.01;      // background noise
    this.base = 0.04;       // typical loudness of speech here, learned as people talk
    this.armed = true;      // a dip between syllables must come before the next tap
    this.lastTap = -Infinity;
    this.counts = { quiet: 0, normal: 0, loud: 0 };
  }
  // rms: loudness 0..1 of a short audio block. talking: whether that sound is a voice.
  // Returns { level, ms } when a tap should be felt now, otherwise null.
  push(rms, talking = true) {
    const t = this.now();
    this.floor = rms < this.floor ? this.floor * 0.9 + rms * 0.1 : this.floor * 0.995 + rms * 0.005;
    let out = null;
    const on = rms > Math.max(this.floor * 2.5, 0.012);
    if (on && this.armed && talking && t - this.lastTap >= this.minGapMs) {
      const ratio = rms / this.base;
      const level = ratio >= 1.9 ? 'loud' : ratio <= 0.5 ? 'quiet' : 'normal';
      this.base = this.base * 0.95 + rms * 0.05;
      this.lastTap = t;
      this.armed = false;
      this.counts[level]++;
      out = { level, ms: VOICE_TAP_MS[level] };
    }
    if (rms < Math.max(this.floor * 1.6, 0.008)) this.armed = true;
    return out;
  }
  // How the words since the last call were said: 'loud', 'quiet' or '' (normal or not sure).
  takeTone() {
    const c = this.counts;
    const n = c.quiet + c.normal + c.loud;
    this.counts = { quiet: 0, normal: 0, loud: 0 };
    if (n < 2) return '';
    if (c.loud / n >= 0.5) return 'loud';
    if (c.quiet / n >= 0.6) return 'quiet';
    return '';
  }
}

// Is a voice "humming" in this block of audio? Vowels and sounds like m, n, z, v, b, d hum;
// s, f, sh, p, t, k and silence don't. The lips hide much of this, so feeling it helps lip-reading.
// Works by finding a steady pitch between 75 and 400 Hz (autocorrelation on a downsampled copy).
export function voicing(samples, rate) {
  const step = Math.max(1, Math.floor(rate / 12000));
  const n = Math.floor(samples.length / step);
  const none = { voiced: false, pitch: 0, clarity: 0 };
  if (n < 64) return none;
  const x = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) { x[i] = samples[i * step]; mean += x[i]; }
  mean /= n;
  const sq = new Float64Array(n + 1); // running sum of squares, to normalize each lag
  for (let i = 0; i < n; i++) { x[i] -= mean; sq[i + 1] = sq[i] + x[i] * x[i]; }
  if (sq[n] < 1e-7) return none;
  const r = rate / step;
  const minLag = Math.max(2, Math.floor(r / 400));
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(r / 75));
  let best = 0, bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    const e = Math.sqrt(sq[n - lag] * (sq[n] - sq[lag]));
    const c = e > 0 ? s / e : 0;
    if (c > best) { best = c; bestLag = lag; }
  }
  return { voiced: best >= 0.6, pitch: bestLag ? Math.round(r / bestLag) : 0, clarity: best };
}

// One block of "buzz with their voice": steady and full when loud, pulsed (feels weaker) when quiet.
// ratio: loudness compared with this conversation's usual speech. ms: how long the block lasts.
export function voiceBuzz(ratio, ms = 50) {
  if (ratio >= 1.9) return [ms + 15];
  const [on, off] = ratio <= 0.5 ? [6, 14] : [14, 6];
  const out = [];
  let t = 0;
  while (t < ms + 15) { out.push(on, off); t += on + off; }
  out.pop();
  return out;
}

// A vibration pattern for words you already have as text: one tap per word (used by the demo and the Feel button).
export function wordTaps(text, tone = '') {
  const ms = VOICE_TAP_MS[tone || 'normal'];
  const words = String(text).split(/\s+/).filter(Boolean).slice(0, 30);
  const out = [];
  words.forEach((w, i) => {
    out.push(ms);
    if (i < words.length - 1) out.push(/[,.?!]$/.test(w) ? 380 : 170);
  });
  return out;
}

function normalizeLine(s) { return String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }

// Fallback when the sound model can't load: alerts on a sudden jump in loudness.
export class LoudDetector {
  constructor() { this.base = 0.02; this.above = 0; }
  // rms: 0..1 loudness of a short audio block. Returns true when a sudden loud sound starts.
  push(rms) {
    const loud = rms > Math.max(0.15, this.base * 6);
    if (!loud) this.base = this.base * 0.98 + rms * 0.02;
    this.above = loud ? this.above + 1 : 0;
    return this.above === 2; // 2 blocks in a row, once per burst
  }
}

export function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// Keeps the caption lines (speech, your replies and [sound] tags) plus the line still being heard.
export class Transcript {
  constructor(max = 300, now = () => Date.now()) {
    this.lines = []; this.interim = ''; this.max = max; this.now = now; this.lastSpeechAt = -Infinity;
  }
  push(line) {
    this.lines.push(line);
    if (this.lines.length > this.max) this.lines.shift();
    return line;
  }
  // Returns { line, replaced }. Android Chrome sometimes sends the same sentence again,
  // growing, as a new final result: that updates the last line instead of repeating it.
  addFinal(text, confidence = 1) {
    const t = String(text).trim();
    this.interim = '';
    if (!t) return null;
    const now = this.now();
    const last = this.lines[this.lines.length - 1];
    if (last && !last.you && !last.tag && now - last.at < 4000) {
      const a = normalizeLine(last.text), b = normalizeLine(t);
      if (a === b || (b.startsWith(a) && a.length >= 4)) {
        last.text = capitalize(t);
        last.confidence = confidence;
        last.at = now;
        this.lastSpeechAt = now;
        return { line: last, replaced: true };
      }
    }
    const newTurn = this.lastSpeechAt !== -Infinity && now - this.lastSpeechAt > TURN_GAP_MS;
    this.lastSpeechAt = now;
    return { line: this.push({ text: capitalize(t), confidence, at: now, newTurn }), replaced: false };
  }
  addYou(text) {
    const t = String(text).trim();
    if (!t) return null;
    this.lastSpeechAt = -Infinity; // whatever they say next starts a new block
    return this.push({ text: t, confidence: 1, at: this.now(), you: true });
  }
  addTag(tag) {
    const t = String(tag).trim();
    if (!t) return null;
    return this.push({ text: t, at: this.now(), tag: true });
  }
  setInterim(text) { this.interim = String(text || '').trim(); }
  clear() { this.lines = []; this.interim = ''; this.lastSpeechAt = -Infinity; }
  toText() {
    return this.lines.map(lineToText).join('\n');
  }
}

export function lineToText(l) {
  if (l.tag) return `[${timeLabel(l.at)}] [${l.text}]`;
  const tone = l.tone === 'loud' ? ' (loudly)' : l.tone === 'quiet' ? ' (quietly)' : '';
  return `${l.newTurn ? '\n' : ''}[${timeLabel(l.at)}] ${l.you ? 'You: ' : l.from ? l.from + ': ' : ''}${l.text}${tone}`;
}

export function timeLabel(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Chrome reports confidence 0 on some platforms, which means "unknown", not "wrong".
export function isUnsure(confidence) {
  return typeof confidence === 'number' && confidence > 0 && confidence < 0.7;
}

// What to tell the user for each speech-recognition error: plain words, and what to do next.
export function speechErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return { fatal: true, text: 'The microphone is blocked for this site. Allow it (the icon next to the web address), then tap Start.' };
    case 'audio-capture':
      return { fatal: true, text: 'The microphone is busy or missing. Close other apps that use it, then tap Start.' };
    case 'network':
      return { fatal: false, text: 'Captions need an internet connection in this browser. Trying again…' };
    case 'language-not-supported':
      return { fatal: true, text: 'This language isn\'t available here. Pick another one in Settings.' };
    case 'no-speech':
    case 'aborted':
      return null; // normal: a quiet room, or we stopped it ourselves
    case 'phrases-not-supported':
      return null; // the browser's speech service can't take name hints: the app starts again without them
    default:
      return { fatal: false, text: 'Captions stopped for a moment. Trying again…' };
  }
}

// Ready-made cards to show the other person.
export const SHOW_CARDS = [
  { label: 'I\'m Deaf', text: 'I\'m Deaf.\nThis phone shows me what you say.\nPlease face me and speak normally.' },
  { label: 'Hard of hearing', text: 'I\'m hard of hearing.\nPlease face me and speak clearly.\nYour words show up on my phone.' },
  { label: 'I lip-read', text: 'I lip-read.\nPlease face me, and don\'t cover your mouth.' },
  { label: 'I sign', text: 'I use sign language.\nPlease type on my phone, or write it down.' },
  { label: 'Type it', text: 'Could you type that on my phone?\nThank you.' },
  { label: 'Interpreter', text: 'I\'m Deaf and use ASL (sign language).\nPlease get a qualified ASL interpreter.\nUntil then, please type on my phone.' },
  { label: 'Emergency', text: 'I\'m Deaf and I need help.\nI can\'t hear you. Please type on my phone\nor write it down. Call 911 for me if needed.' },
];

export const DEFAULT_SHOW_CARD = SHOW_CARDS[0].text;

export const QUICK_PHRASES = [
  'Could you say that again?',
  'A bit slower, please.',
  'Please face me so I can see your lips.',
  'Could you type it on my phone?',
  'Please write it down.',
  'One moment, please.',
  'Yes',
  'No',
  'Thank you!',
];

// Scripted conversation for the demo: no microphone needed.
// The demo is a 45-second tour of everything: note = what the banner says; act = a screen it opens.
export const DEMO_SCRIPT = [
  { at: 0,     note: '1 of 6 · Live captions: who is talking, how they sound, and how fast' },
  { at: 700,   interim: 'Hi there' },
  { at: 1700,  final: 'Hi there, thanks for coming in today.', confidence: 0.94, voice: 'A' },
  { at: 2900,  interim: 'Can I get you' },
  { at: 4000,  final: 'Can I get you something to drink while you wait?', confidence: 0.9, voice: 'A' },
  { at: 5300,  final: 'Great news, the doctor is right on time today. Awesome!', confidence: 0.92, voice: 'B' },
  { at: 6600,  note: '2 of 6 · Sound alerts: a buzz, a flash, and the sound written in' },
  { at: 7000,  sound: 'doorbell' },
  { at: 8400,  final: 'Oh, that\'s the door. One second.', confidence: 0.88, tone: 'quiet', voice: 'A' },
  { at: 9600,  interim: '{name} are you' },
  { at: 10800, final: '{name}, are you ready? The doctor can see you now.', confidence: 0.83, tone: 'loud', voice: 'B' },
  { at: 12000, tag: 'laughter' },
  { at: 12800, final: 'Just kidding, take your time.', confidence: 0.9, voice: 'B' },
  { at: 14000, final: 'Ugh, the printer is jammed again.', confidence: 0.86, voice: 'A' },
  { at: 15400, note: '2 of 6 · Urgent alerts fill the screen until you tap "I\'ve seen it"' },
  { at: 15600, sound: 'alarm' },
  { at: 18800, act: 'dismiss' },
  { at: 19300, final: 'Sorry, that alarm is only a test. No need to leave.', confidence: 0.55, voice: 'A' },
  { at: 20800, note: '3 of 6 · Talk back: show a card, or a quick reply in big letters' },
  { at: 21200, act: 'card' },
  { at: 23600, act: 'reply' },
  { at: 25800, act: 'closeShow' },
  { at: 26200, note: '4 of 6 · Catch me up: what you were asked, and what matters' },
  { at: 26400, act: 'recap' },
  { at: 29600, act: 'closeRecap' },
  { at: 30000, note: '5 of 6 · Home map: each sound lights up its room' },
  { at: 30200, act: 'map' },
  { at: 33400, act: 'closeMap' },
  { at: 33800, note: '6 of 6 · Feel the music: taps with the beat, colors show low and high notes, words grow with the singing' },
  { at: 34000, act: 'music' },
  { at: 41800, act: 'closeMusic' },
  { at: 42000, note: '· Also in Settings: night guard with a wake-up alarm, lip-reading, face to face, and linked phones' },
  { at: 44500, end: true },
];

// ---------- training the lip-reading buzz (machine learning) ----------
// Transfer learning: YAMNet, a neural network trained on millions of sound clips, describes every
// half second of sound as 521 scores (speech, music, dishes, engine, fan, ...). The training lab records
// labeled examples of each type of sound in your own places, and trains a classifier on top of those
// scores that sorts sound into your types. The lip-reading buzz only runs while the type is Talking.

export const YAMNET_CLASSES = 521;
export const TALKING = 'Talking';

// Keeps only the scores that matter (most of the 521 are near zero), so recordings stay small.
// categories: [{ index, score }] from the sound model. Returns [[index, score], ...].
export function sparseScores(categories, min = 0.005) {
  const out = [];
  for (const c of categories || []) if (c.score >= min) out.push([c.index, Math.round(c.score * 1000) / 1000]);
  return out.sort((a, b) => a[0] - b[0]);
}

export function denseScores(sparse, n = YAMNET_CLASSES) {
  const v = new Float32Array(n);
  for (const [i, s] of sparse || []) if (i >= 0 && i < n) v[i] = s;
  return v;
}

// Which sound type a recording teaches: every kind of talking is one type, Talking.
export function recordingClass(r) { return r.cls || (r.talk ? TALKING : r.kind); }

// The types of sound the lab can be taught, and what each one does in the app:
// talk = the lip-reading buzz follows it; alert = raises that sound alert; tag = writes it into the captions;
// ignore = everyday noise it should learn to leave alone (fewer false alerts and buzzes).
export const LAB_TYPES = [
  { name: TALKING, role: 'talk', group: 'Conversation' },
  { name: 'Smoke or fire alarm', role: 'alert', alert: 'alarm', group: 'Alerts' },
  { name: 'Siren or car horn', role: 'alert', alert: 'siren', group: 'Alerts' },
  { name: 'Glass breaking', role: 'alert', alert: 'glass', group: 'Alerts' },
  { name: 'Doorbell or knock', role: 'alert', alert: 'doorbell', group: 'Alerts' },
  { name: 'Baby crying', role: 'alert', alert: 'baby', group: 'Alerts' },
  { name: 'Phone ringing', role: 'alert', alert: 'phone', group: 'Alerts' },
  { name: 'Dog barking', role: 'alert', alert: 'dog', group: 'Alerts' },
  { name: 'Water running', role: 'alert', alert: 'water', group: 'Alerts' },
  { name: 'Laughter', role: 'tag', tag: 'laughter', group: 'Caption tags' },
  { name: 'Applause', role: 'tag', tag: 'applause', group: 'Caption tags' },
  { name: 'Music', role: 'tag', tag: 'music', group: 'Caption tags' },
  { name: 'Singing', role: 'tag', tag: 'singing', group: 'Caption tags' },
  { name: 'Crying', role: 'tag', tag: 'crying', group: 'Caption tags' },
  { name: 'Coughing', role: 'tag', tag: 'coughing', group: 'Caption tags' },
  { name: 'Quiet room', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'TV or music', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'Kitchen and dishes', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'Traffic or outside', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'Typing or touching the phone', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'Footsteps and doors', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'Fan or air conditioning', role: 'ignore', group: 'Everyday noise (leave alone)' },
  { name: 'Running appliance', role: 'ignore', group: 'Everyday noise (leave alone)' },
];

export function roleOf(name) {
  const t = LAB_TYPES.find(x => x.name === name);
  if (!t) return { role: name === TALKING ? 'talk' : 'ignore' };
  const r = { role: t.role };
  if (t.alert) r.alert = t.alert;
  if (t.tag) r.tag = t.tag;
  return r;
}

// Words for what a type does, shown in the lab.
export function roleWords(name) {
  const r = roleOf(name);
  if (r.role === 'talk') return 'lip-reading buzz';
  if (r.role === 'alert') return `${SOUND_TYPES[r.alert].title.toLowerCase()} alert`;
  if (r.role === 'tag') return `[${r.tag}] in captions`;
  return 'left alone';
}

// Alerts and caption tags are short sounds: a doorbell lasts a second or two of an 8-second recording.
// Only the half-seconds where the sound was actually there are kept (the louder ones), so the model
// isn't taught that silence is a doorbell. levels: loudness of each half-second.
export function keepSoundFrames(frames, levels) {
  if (!frames.length || frames.length !== levels.length) return frames;
  const sorted = [...levels].sort((a, b) => a - b);
  const quiet = sorted[Math.floor(sorted.length * 0.2)];
  const mid = sorted[Math.floor(sorted.length / 2)];
  const cut = Math.max(quiet * 2.5, mid);
  return frames.filter((_, i) => levels[i] >= cut && levels[i] > 0.003);
}

// Turns the trained model's answers into alerts and caption tags. Like the built-in alerts, a type must
// be heard in 2 of the last 3 half-seconds (one odd moment doesn't buzz you). Tags wait 12 s before repeating;
// alerts use the app's own cooldowns.
export class TrainedEvents {
  constructor({ now = () => Date.now() } = {}) { this.now = now; this.hist = []; this.last = {}; }
  push(model, probs) {
    const roles = model.roles || {};
    const frame = new Set();
    model.classes.forEach((c, i) => {
      const r = roles[c];
      if (!r) return;
      if (r.role === 'alert' && probs[i] >= (model.alertMin ?? 0.6)) frame.add(c);
      if (r.role === 'tag' && probs[i] >= (model.tagMin ?? 0.6)) frame.add(c);
    });
    this.hist.push(frame);
    if (this.hist.length > 3) this.hist.shift();
    const out = { alerts: [], tags: [] };
    const t = this.now();
    for (const c of frame) {
      if (this.hist.filter(f => f.has(c)).length < 2) continue;
      const r = roles[c];
      if (r.role === 'alert') out.alerts.push(r.alert);
      else {
        if (this.last[c] !== undefined && t - this.last[c] < 12000) continue;
        this.last[c] = t;
        out.tags.push(r.tag);
      }
    }
    return out;
  }
  reset() { this.hist = []; }
}

// True when the trained model is sure this is everyday noise you taught it to leave alone.
export function isIgnoredNoise(model, probs, min = 0.6) {
  let top = 0;
  for (let c = 1; c < probs.length; c++) if (probs[c] > probs[top]) top = c;
  const r = model.roles && model.roles[model.classes[top]];
  return !!r && r.role === 'ignore' && probs[top] >= min;
}

// Softmax regression (a one-layer neural network) on the sound model's scores.
// X: dense score vectors, labels: class names. Only the scores that are ever active in the examples
// are used (up to maxDims, the most varied ones), which keeps training fast on a phone.
// Types are weighted equally, so recording more of one type doesn't tip the answers toward it.
export function trainSoundTypes(X, labels, { epochs = 250, lr = 0.5, l2 = 0.002, maxDims = 160 } = {}) {
  const classes = [...new Set(labels)].sort((a, b) => (a === TALKING ? -1 : b === TALKING ? 1 : a.localeCompare(b)));
  const K = classes.length, n = X.length, D = X[0].length;
  const y = labels.map(l => classes.indexOf(l));

  // choose the inputs: scores that move between examples
  const mean0 = new Float64Array(D), var0 = new Float64Array(D);
  for (const x of X) for (let j = 0; j < D; j++) mean0[j] += x[j] / n;
  for (const x of X) for (let j = 0; j < D; j++) var0[j] += (x[j] - mean0[j]) ** 2 / n;
  const dims = [...Array(D).keys()].filter(j => var0[j] > 1e-6).sort((a, b) => var0[b] - var0[a]).slice(0, maxDims).sort((a, b) => a - b);
  const d = dims.length;
  const mean = dims.map(j => mean0[j]), sd = dims.map(j => Math.sqrt(var0[j]) || 1);
  const Z = X.map(x => dims.map((j, k) => (x[j] - mean[k]) / sd[k]));

  const count = new Array(K).fill(0);
  y.forEach(c => count[c]++);
  const cw = count.map(c => n / (K * Math.max(1, c)));
  const W = Array.from({ length: K }, () => new Float64Array(d));
  const b = new Float64Array(K);
  const p = new Float64Array(K);
  for (let e = 0; e < epochs; e++) {
    const gW = Array.from({ length: K }, () => new Float64Array(d));
    const gb = new Float64Array(K);
    for (let i = 0; i < n; i++) {
      const z = Z[i];
      let mx = -Infinity;
      for (let c = 0; c < K; c++) {
        let s = b[c];
        const w = W[c];
        for (let k = 0; k < d; k++) s += w[k] * z[k];
        p[c] = s;
        if (s > mx) mx = s;
      }
      let sum = 0;
      for (let c = 0; c < K; c++) { p[c] = Math.exp(p[c] - mx); sum += p[c]; }
      const wt = cw[y[i]];
      for (let c = 0; c < K; c++) {
        const g = (p[c] / sum - (c === y[i] ? 1 : 0)) * wt;
        if (!g) continue;
        const gw = gW[c];
        for (let k = 0; k < d; k++) gw[k] += g * z[k];
        gb[c] += g;
      }
    }
    for (let c = 0; c < K; c++) {
      for (let k = 0; k < d; k++) W[c][k] -= lr * (gW[c][k] / n + l2 * W[c][k]);
      b[c] -= lr * gb[c] / n;
    }
  }
  const r4 = x => Math.round(x * 10000) / 10000;
  return {
    version: 3, kind: 'sound-types', classes, roles: Object.fromEntries(classes.map(c => [c, roleOf(c)])),
    dims, mean: mean.map(r4), std: sd.map(r4),
    W: W.map(w => Array.from(w, r4)), b: Array.from(b, r4),
    threshold: 0.5, attack: 1, hold: 2, voicedMin: 0.6, loudRatio: 1.9, alertMin: 0.6, tagMin: 0.6,
    examples: Object.fromEntries(classes.map((c, i) => [c, count[i]])), trainedAt: Date.now(),
  };
}

// Chance of each sound type for one half second of sound (dense scores). Same order as model.classes.
export function soundTypeProbs(model, x) {
  const K = model.classes.length, p = new Array(K);
  let mx = -Infinity;
  for (let c = 0; c < K; c++) {
    let s = model.b[c];
    const w = model.W[c];
    for (let k = 0; k < model.dims.length; k++) s += w[k] * (x[model.dims[k]] - model.mean[k]) / model.std[k];
    p[c] = s;
    if (s > mx) mx = s;
  }
  let sum = 0;
  for (let c = 0; c < K; c++) { p[c] = Math.exp(p[c] - mx); sum += p[c]; }
  return p.map(v => v / sum);
}

export function talkingProb(model, x) {
  const i = model.classes.indexOf(TALKING);
  return i < 0 ? 0 : soundTypeProbs(model, x)[i];
}

// How the model does on examples: overall, per type, which types it mixes up,
// how often it would buzz with nobody talking, and how often it would miss talking.
export function scoreSoundTypes(model, X, labels, threshold = model.threshold) {
  const K = model.classes.length;
  const confusion = Array.from({ length: K }, () => new Array(K).fill(0));
  let ok = 0, fb = 0, negs = 0, miss = 0, poss = 0;
  const ti = model.classes.indexOf(TALKING);
  X.forEach((x, i) => {
    const p = soundTypeProbs(model, x);
    let top = 0;
    for (let c = 1; c < K; c++) if (p[c] > p[top]) top = c;
    const truth = model.classes.indexOf(labels[i]);
    if (truth < 0) return;
    confusion[truth][top]++;
    if (truth === top) ok++;
    const buzz = ti >= 0 && p[ti] >= threshold;
    if (truth === ti) { poss++; if (!buzz) miss++; } else { negs++; if (buzz) fb++; }
  });
  const perClass = model.classes.map((name, c) => {
    const total = confusion[c].reduce((a, v) => a + v, 0);
    return { name, total, right: total ? confusion[c][c] / total : 0 };
  });
  const mixups = [];
  for (let a = 0; a < K; a++) for (let c = 0; c < K; c++) {
    if (a !== c && confusion[a][c]) mixups.push({ was: model.classes[a], heardAs: model.classes[c], times: confusion[a][c] });
  }
  mixups.sort((m1, m2) => m2.times - m1.times);
  const n = confusion.flat().reduce((a, v) => a + v, 0);
  return { accuracy: n ? ok / n : 0, falseBuzz: negs ? fb / negs : 0, missed: poss ? miss / poss : 0, perClass, mixups, confusion, n };
}

// Holds back every 4th recording of each type for testing, so the score shows how it does on sound
// it hasn't learned from. With too few recordings it tests on everything (and says so).
export function splitRecordings(recs, classOf = recordingClass) {
  const train = [], test = [], seen = {};
  for (const r of recs) {
    const k = classOf(r);
    seen[k] = (seen[k] || 0) + 1;
    (seen[k] % 4 === 0 ? test : train).push(r);
  }
  const types = Object.keys(seen);
  const ok = types.length >= 2 && types.every(t => test.some(r => classOf(r) === t) && train.some(r => classOf(r) === t));
  return ok ? { train, test, heldOut: true } : { train: recs, test: recs, heldOut: false };
}

// Smooths the model's answers (one every half second): it must hear talking for `attack` answers before
// buzzing starts, and `hold` answers of something else are ridden over, so pauses between words don't stop it.
export class SpeechGate {
  constructor({ attack = 1, hold = 2 } = {}) { this.attack = attack; this.hold = hold; this.run = 0; this.off = 0; this.on = false; }
  push(talk) {
    if (talk) { this.run++; this.off = 0; if (this.run >= this.attack) this.on = true; }
    else { this.run = 0; if (this.on && ++this.off > this.hold) this.on = false; }
    return this.on;
  }
}

// Reads the product site's voice-model.json. Copes with a file where the new training was pasted under the
// old text instead of replacing it (two JSON objects, one per line): the last training in the file wins.
export function parseModelFile(text) {
  const s = String(text || '').trim();
  try { return JSON.parse(s); } catch { /* not one object: look line by line */ }
  let found = null;
  for (const line of s.split(/\r?\n/)) {
    try { const o = JSON.parse(line); if (o && typeof o === 'object' && o.version >= 2) found = o; } catch { /* skip */ }
  }
  return found;
}

// ---------- who is talking ----------
// A rough voice print for each caption line: the voice's pitch (in semitones, so a man's and a woman's voice
// sit far apart) and how bright it sounds. Gathered from the voiced moments while the line was spoken.
const semis = hz => 12 * Math.log2(hz / 100);
export class VoicePrint {
  constructor() { this.reset(); }
  reset() { this.pitches = []; this.bright = []; }
  // samples: one block of sound (~40 ms); floor: the room's quiet level, so background hum isn't measured
  push(samples, rate, rms, floor = 0) {
    if (rms < Math.max(0.006, floor * 2.5)) return;
    const v = voicing(samples, rate);
    if (!v.voiced || v.pitch < 70 || v.pitch > 420) return;
    let d = 0, e = 0;
    for (let i = 1; i < samples.length; i++) { const x = samples[i] - samples[i - 1]; d += x * x; e += samples[i] * samples[i]; }
    this.pitches.push(semis(v.pitch));
    this.bright.push(e > 0 ? Math.sqrt(d / e) : 0);
  }
  // The print for the words just spoken, or null if too little voice was heard to tell.
  take() {
    const n = this.pitches.length;
    if (n < 6) { this.reset(); return null; }
    const mid = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const p = { pitch: mid(this.pitches), bright: mid(this.bright), n };
    this.reset();
    return p;
  }
}

// Sorts lines into voices (A, B, C, D). A print close to a known voice is that voice, otherwise a new one.
// It's a guess from how the voices sound, not who they are: the app says so, and you can name them.
export const VOICE_IDS = ['A', 'B', 'C', 'D'];
export class SpeakerTracker {
  constructor({ near = 2.6 } = {}) { this.near = near; this.voices = []; }
  // With the glasses' microphones, where the voice came from helps too: two similar voices on
  // different sides of the table are still two people.
  dist(v, p) {
    let d = Math.abs(v.pitch - p.pitch) + Math.abs(v.bright - p.bright) * 6;
    if (typeof v.angle === 'number' && typeof p.angle === 'number') d += Math.abs(v.angle - p.angle) / 25;
    return d;
  }
  assign(p) {
    if (!p) return null;
    let best = null, bd = Infinity;
    for (const v of this.voices) { const d = this.dist(v, p); if (d < bd) { bd = d; best = v; } }
    if (!best || (bd > this.near && this.voices.length < VOICE_IDS.length)) {
      best = { id: VOICE_IDS[this.voices.length], pitch: p.pitch, bright: p.bright, angle: p.angle, n: 0 };
      this.voices.push(best);
    }
    const w = Math.min(best.n, 12);
    best.pitch = (best.pitch * w + p.pitch) / (w + 1);
    best.bright = (best.bright * w + p.bright) / (w + 1);
    if (typeof p.angle === 'number') best.angle = typeof best.angle === 'number' ? (best.angle * w + p.angle) / (w + 1) : p.angle;
    best.n++;
    return best.id;
  }
  get count() { return this.voices.length; }
  reset() { this.voices = []; }
}

// ---------- while you were away ----------
// While the app is out of sight (screen off, another app), alerts, your name and speech are noted;
// coming back shows what happened, so nothing important is missed.
export class AwayLog {
  constructor() { this.since = null; this.events = []; }
  leave(t) { if (this.since === null) { this.since = t; this.events = []; } }
  get away() { return this.since !== null; }
  // ev: { kind: 'alert', title, level, at } | { kind: 'name', text, at } | { kind: 'line', at }
  note(ev) { if (this.since !== null) this.events.push(ev); }
  back(t) {
    if (this.since === null) return null;
    const since = this.since, events = this.events;
    this.since = null; this.events = [];
    if (t - since < 15000) return null;
    const alerts = events.filter(e => e.kind === 'alert');
    const names = events.filter(e => e.kind === 'name');
    const lines = events.filter(e => e.kind === 'line').length;
    if (!alerts.length && !names.length && !lines) return null;
    return { since, minutes: Math.max(1, Math.round((t - since) / 60000)), alerts, names, lines, urgent: alerts.some(a => a.level === 'urgent') };
  }
}
export function awayItems(s) {
  const out = [];
  for (const a of s.alerts) out.push({ text: `${a.title} at ${timeLabel(a.at)}`, level: a.level });
  for (const n of s.names) out.push({ text: `Someone said “${n.text}” at ${timeLabel(n.at)}`, level: 'attention' });
  if (s.lines) out.push({ text: `${s.lines} line${s.lines > 1 ? 's' : ''} of talking`, level: 'info' });
  return out;
}

// ---------- help for urgent alerts ----------
// A text message to someone you chose, for alarms you may not be able to deal with alone.
// The phone's messages app opens with it written; you still tap send.
export function helpMessageLink(number, title, at) {
  const num = String(number || '').replace(/[^\d+]/g, '');
  if (num.replace(/\D/g, '').length < 3) return '';
  const body = `Sightline: my phone heard "${title}" at ${timeLabel(at)}. I'm deaf or hard of hearing and may not hear it. Please check on me.`;
  return `sms:${num}?&body=${encodeURIComponent(body)}`;
}

// ---------- where a sound came from ----------
// The glasses have microphones on both arms (about 14 cm apart). Sound from the left reaches the left
// microphone a fraction of a millisecond before the right one; that delay gives the direction.
// GCC-PHAT: cross-correlate the two channels with every frequency weighted equally, so the delay
// stands out even in a room with echoes.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
// Delay of b behind a, in samples (positive: the sound reached a first), and how clear the peak is.
export function gccDelay(a, b, maxLag) {
  let n = 1;
  while (n < a.length * 2) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  for (let i = 0; i < a.length; i++) { ar[i] = a[i]; br[i] = b[i]; }
  fft(ar, ai); fft(br, bi);
  for (let k = 0; k < n; k++) {
    // conj(A) * B, normalized
    const r = ar[k] * br[k] + ai[k] * bi[k], m = ar[k] * bi[k] - ai[k] * br[k];
    const mag = Math.hypot(r, m) || 1;
    ar[k] = r / mag; ai[k] = -m / mag; // conjugate, so the forward FFT acts as an inverse
  }
  fft(ar, ai);
  let best = -Infinity, lag = 0, sum = 0;
  for (let l = -maxLag; l <= maxLag; l++) {
    const v = ar[(l + n) % n];
    sum += Math.abs(v);
    if (v > best) { best = v; lag = l; }
  }
  const mean = sum / (2 * maxLag + 1);
  return { lag, clarity: mean > 0 ? best / mean : 0 };
}

const SPEED_OF_SOUND = 343;
// Angle in degrees: -90 = fully left, 0 = straight ahead (or behind), 90 = fully right.
// channels: [left, right] or, from four microphones, [left front, left back, right front, right back].
export function soundDirection(channels, rate, { spacing = 0.14, armGap = 0.03 } = {}) {
  if (!channels || channels.length < 2) return null;
  const four = channels.length >= 4;
  const L = four ? mix(channels[0], channels[1]) : channels[0];
  const R = four ? mix(channels[2], channels[3]) : channels[1];
  if (sameSignal(L, R)) return null; // one microphone copied to both sides: no direction to find
  const maxLag = Math.ceil(spacing / SPEED_OF_SOUND * rate) + 1;
  const { lag, clarity } = gccDelay(L, R, maxLag);
  if (clarity < 3) return null;
  // R behind L (lag > 0) means the sound reached the left first
  const s = Math.max(-1, Math.min(1, lag * SPEED_OF_SOUND / (rate * spacing)));
  const angle = -Math.round(Math.asin(s) * 180 / Math.PI);
  let behind = null;
  if (four) {
    const ml = Math.ceil(armGap / SPEED_OF_SOUND * rate) + 1;
    const f = gccDelay(channels[0], channels[1], ml), g = gccDelay(channels[2], channels[3], ml);
    const vote = Math.sign(f.lag) + Math.sign(g.lag); // back mic hears it first: from behind
    if (vote !== 0) behind = vote < 0;
  }
  return { angle, behind, clarity };
}
function mix(a, b) { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = (a[i] + b[i]) / 2; return o; }
function sameSignal(a, b) {
  let d = 0, e = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - b[i]; d += x * x; e += a[i] * a[i]; }
  return e === 0 || d / e < 1e-4;
}
// Words and an arrow for a direction.
export function directionWords(dir) {
  if (!dir) return null;
  const a = dir.angle;
  const side = a <= -55 ? 'left' : a <= -20 ? 'front-left' : a < 20 ? 'ahead' : a < 55 ? 'front-right' : 'right';
  if (dir.behind && side === 'ahead') return { arrow: '↓', text: 'behind you', side: 'behind' };
  if (dir.behind && side !== 'left' && side !== 'right') {
    const back = side === 'front-left' ? 'behind, left' : 'behind, right';
    return { arrow: side === 'front-left' ? '↙' : '↘', text: back, side: back };
  }
  const map = { left: ['←', 'on your left'], 'front-left': ['↖', 'ahead, left'], ahead: ['↑', dir.behind === false ? 'in front of you' : 'ahead or behind'], 'front-right': ['↗', 'ahead, right'], right: ['→', 'on your right'] };
  return { arrow: map[side][0], text: map[side][1], side };
}
// Averages the directions heard over a stretch of time (a spoken line, an alert), ignoring unclear moments.
export class DirectionTrack {
  constructor(max = 200) { this.max = max; this.reset(); }
  reset() { this.items = []; }
  push(dir) { if (!dir) return; this.items.push({ angle: dir.angle, behind: dir.behind }); if (this.items.length > this.max) this.items.shift(); }
  static sum(items) {
    if (items.length < 3) return null;
    const s = items.map(i => i.angle).sort((x, y) => x - y);
    const vote = items.reduce((v, i) => v + (i.behind === null || i.behind === undefined ? 0 : i.behind ? 1 : -1), 0);
    return { angle: s[Math.floor(s.length / 2)], behind: vote === 0 ? null : vote > 0 };
  }
  take() { const out = DirectionTrack.sum(this.items); this.reset(); return out; }
  peek(last = 8) { return DirectionTrack.sum(this.items.slice(-last)); }
}

// ---------- night guard ----------
// For sleeping: only the sounds worth waking up for. If nobody answers an alert it gets stronger:
// 0 s buzz and flash, 30 s nonstop strobe and long buzzes, 60 s it asks for help (text your contact).
export const NIGHT_SOUNDS = ['alarm', 'siren', 'glass', 'baby', 'doorbell'];
export function nightStage(msSinceAlert) {
  if (msSinceAlert >= 60000) return 3;
  if (msSinceAlert >= 30000) return 2;
  return 1;
}

// ---------- speech practice ----------
// For deaf and hard-of-hearing people who want to practise speaking: you can't hear yourself, so the
// camera shows your mouth shape against the target, and the microphone shows your loudness, pitch and
// whether the words could be understood. A helper, not a speech therapist.

// Mouth shapes, checked with the face model's blendshapes (0 to 1): what each one needs.
export const MOUTH_SHAPES = [
  { id: 'ah', sound: 'ah', example: 'father, hot', tip: 'Drop your jaw. Mouth wide open, lips relaxed.',
    want: { jawOpen: [0.35, 1], pucker: [0, 0.3] } },
  { id: 'ee', sound: 'ee', example: 'see, me', tip: 'Smile wide. Teeth nearly together, lips stretched to the sides.',
    want: { smile: [0.3, 1], jawOpen: [0, 0.3], pucker: [0, 0.2] } },
  { id: 'oo', sound: 'oo', example: 'moon, blue', tip: 'Push your lips forward into a small round circle, like a kiss.',
    want: { pucker: [0.45, 1], jawOpen: [0, 0.35], smile: [0, 0.2] } },
  { id: 'oh', sound: 'oh', example: 'go, no', tip: 'Round lips, a bigger circle than "oo". Jaw a little open.',
    want: { funnel: [0.2, 1], jawOpen: [0.15, 0.6], smile: [0, 0.25] } },
  { id: 'mbp', sound: 'm  b  p', example: 'mom, baby, pop', tip: 'Press your lips together, then open them.',
    want: { jawOpen: [0, 0.08], funnel: [0, 0.2], press: [0.05, 1] } },
  { id: 'fv', sound: 'f  v', example: 'fish, van', tip: 'Rest your top teeth lightly on your bottom lip.',
    want: { rollLower: [0.2, 1], jawOpen: [0, 0.25] } },
];
// The face model's blendshape names, combined into the few that matter for speech.
export function mouthFeatures(b) {
  const g = k => (b && typeof b[k] === 'number' ? b[k] : 0);
  return {
    jawOpen: g('jawOpen'),
    pucker: g('mouthPucker'),
    funnel: g('mouthFunnel'),
    smile: Math.max((g('mouthSmileLeft') + g('mouthSmileRight')) / 2, (g('mouthStretchLeft') + g('mouthStretchRight')) / 2),
    press: Math.max((g('mouthPressLeft') + g('mouthPressRight')) / 2, g('mouthClose')),
    rollLower: g('mouthRollLower'),
  };
}
// 0..1: how close the mouth is to the target shape, and the one thing to fix first.
export function mouthScore(features, shape) {
  let total = 0, worst = 1, fix = '';
  const words = {
    jawOpen: ['open your mouth wider', 'close your jaw a little'],
    pucker: ['push your lips forward more', 'relax your lips, less forward'],
    funnel: ['round your lips more', 'less round'],
    smile: ['stretch your lips wider, like a smile', 'less smile'],
    press: ['press your lips together', 'lips less pressed'],
    rollLower: ['top teeth on your bottom lip', 'less lip under the teeth'],
  };
  const keys = Object.keys(shape.want);
  for (const k of keys) {
    const [lo, hi] = shape.want[k], v = features[k] || 0;
    const off = v < lo ? lo - v : v > hi ? v - hi : 0;
    const s = Math.max(0, 1 - off / 0.25);
    total += s;
    if (s < worst) { worst = s; fix = words[k][v < lo ? 0 : 1]; }
  }
  const score = 0.5 * worst + 0.5 * (total / keys.length);
  return { score: Math.round(score * 100) / 100, fix: worst >= 0.95 ? '' : fix };
}
// Holding the shape for a moment counts, so one lucky frame doesn't.
export class HoldTimer {
  constructor(ms = 1000, min = 0.8) { this.ms = ms; this.min = min; this.since = null; this.done = false; }
  push(score, t) {
    if (score >= this.min) { if (this.since === null) this.since = t; if (!this.done && t - this.since >= this.ms) { this.done = true; return true; } }
    else this.since = null;
    return false;
  }
  progress(t) { return this.since === null ? 0 : Math.min(1, (t - this.since) / this.ms); }
  reset() { this.since = null; this.done = false; }
}

// Loudness in decibels above the room's quiet level: 15 to 35 is a comfortable speaking voice.
export function loudnessZone(dbAboveRoom) {
  if (dbAboveRoom < 8) return { zone: 'none', words: 'No voice yet' };
  if (dbAboveRoom < 15) return { zone: 'quiet', words: 'Too quiet: use more breath' };
  if (dbAboveRoom <= 35) return { zone: 'good', words: 'Good, easy to hear' };
  return { zone: 'loud', words: 'Too loud: softer' };
}
export function dbAbove(rms, floor) { return 20 * Math.log10(Math.max(rms, 1e-6) / Math.max(floor, 1e-5)); }

// The shape of a sentence's pitch: questions go up at the end, statements come down.
// pitches: [{ t (ms), hz }] of the voiced moments.
export function pitchShape(pitches) {
  if (!pitches || pitches.length < 6) return null;
  const st = pitches.map(p => ({ t: p.t / 1000, s: 12 * Math.log2(p.hz / 100) }));
  const n = st.length, tail = st.slice(Math.floor(n * 0.6)), head = st.slice(0, Math.max(2, Math.floor(n * 0.4)));
  const avg = a => a.reduce((x, y) => x + y.s, 0) / a.length;
  const change = avg(tail) - avg(head);
  const all = st.map(p => p.s).sort((a, b) => a - b);
  const range = all[Math.floor(n * 0.9)] - all[Math.floor(n * 0.1)];
  const shape = change >= 1.5 ? 'rising' : change <= -1.5 ? 'falling' : 'flat';
  return { shape, change: Math.round(change * 10) / 10, range: Math.round(range * 10) / 10, median: Math.round(100 * 2 ** (all[Math.floor(n / 2)] / 12)) };
}

// Which words the phone understood, compared with what you meant to say.
export function wordCheck(target, heard) {
  const t = String(target).split(/\s+/).map(normalize).filter(Boolean);
  const h = String(heard || '').split(/\s+/).map(normalize).filter(Boolean);
  const used = new Set();
  const words = t.map(w => {
    let ok = false;
    for (let i = 0; i < h.length; i++) {
      if (used.has(i)) continue;
      const tol = w.length >= 5 ? 1 : 0;
      if (h[i] === w || editDistance(h[i], w) <= tol) { used.add(i); ok = true; break; }
    }
    return { word: w, ok };
  });
  const right = words.filter(w => w.ok).length;
  return { words, score: t.length ? Math.round(right / t.length * 100) / 100 : 0 };
}

export const SAY_LISTS = [
  { id: 'daily', title: 'Everyday phrases', items: ['Hello, how are you?', 'Thank you very much', 'Can you help me, please?', 'Where is the bathroom?', 'I would like some water', 'My name is'] },
  { id: 'pairs', title: 'Sounds that look alike on the lips', items: ['bat', 'pat', 'mat', 'fan', 'van', 'see', 'she', 'sip', 'zip', 'time', 'dime'] },
  { id: 'questions', title: 'Questions (make your voice go up)', items: ['Are you coming?', 'Is it ready?', 'Can I sit here?', 'Do you like it?'] },
];

// ---------- Field test (test.html): measure how well Sightline works with real people ----------
export const FIELD_SENTENCES = [
  'The bus to the library leaves at noon.',
  'Can you pass me the salt, please?',
  'My sister plays soccer on Saturdays.',
  'Turn left at the second light.',
  'We need milk, eggs and bread.',
  'The meeting moved to Thursday at three.',
  'Please close the window, it is cold.',
  'Where did you park the car?',
  'Dinner will be ready in ten minutes.',
  'The doctor can see you now.',
];
export const FIELD_CONDITIONS = [
  { id: 'quiet', label: 'Quiet room, close by' },
  { id: 'noise', label: 'TV or music on' },
  { id: 'far', label: 'Two or more metres away' },
  { id: 'crowd', label: 'Other people talking' },
];
export const FIELD_SOUNDS = ['alarm', 'doorbell', 'phone', 'baby', 'dog', 'siren', 'glass', 'water', 'none'];

const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const median = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = x => x === null ? null : Math.round(x * 100);
// trials: { kind: 'caption', cond, score (0-1) } | { kind: 'sound', target, alerts: [types], latencyMs }
export function summarizeField(trials) {
  const caps = trials.filter(t => t.kind === 'caption');
  const byCond = {};
  for (const c of FIELD_CONDITIONS) {
    const xs = caps.filter(t => t.cond === c.id).map(t => t.score);
    if (xs.length) byCond[c.id] = { label: c.label, n: xs.length, accuracy: pct(mean(xs)) };
  }
  const sounds = trials.filter(t => t.kind === 'sound');
  const byTarget = {};
  for (const t of sounds.filter(s => s.target !== 'none')) {
    const b = byTarget[t.target] || (byTarget[t.target] = { n: 0, hits: 0, wrong: 0, lat: [] });
    b.n++;
    if (t.alerts.includes(t.target)) { b.hits++; if (t.latencyMs != null) b.lat.push(t.latencyMs); }
    b.wrong += t.alerts.filter(a => a !== t.target).length;
  }
  for (const b of Object.values(byTarget)) { b.hitRate = pct(b.hits / b.n); b.medianSeconds = b.lat.length ? Math.round(median(b.lat) / 100) / 10 : null; delete b.lat; }
  const quiet = sounds.filter(s => s.target === 'none');
  const hits = Object.values(byTarget).reduce((a, b) => a + b.hits, 0);
  const n = Object.values(byTarget).reduce((a, b) => a + b.n, 0);
  const fb = trials.filter(t => t.kind === 'feedback');
  return {
    feedback: { n: fb.length, rating: fb.length ? Math.round(mean(fb.map(t => t.rating)) * 10) / 10 : null, comments: fb.filter(t => t.comment).map(t => t.comment) },
    caption: { n: caps.length, accuracy: pct(mean(caps.map(t => t.score))), byCond },
    sound: { n, hitRate: n ? pct(hits / n) : null, byTarget, quietTrials: quiet.length, falseAlerts: quiet.reduce((a, t) => a + t.alerts.length, 0) },
  };
}
const csvCell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function fieldCSV(trials) {
  const head = ['time', 'kind', 'tester', 'condition_or_sound', 'said_or_alerts', 'heard', 'score_or_hit', 'seconds'];
  const rows = trials.map(t => t.kind === 'feedback'
    ? [new Date(t.at).toISOString(), 'feedback', t.tester, t.rating + '/5', t.comment, '', '', '']
    : t.kind === 'caption'
    ? [new Date(t.at).toISOString(), 'caption', t.tester, t.cond, t.target, t.heard, Math.round(t.score * 100) + '%', '']
    : [new Date(t.at).toISOString(), 'sound', t.tester, t.target, t.alerts.join(' '), '', t.target === 'none' ? (t.alerts.length ? 'false alert' : 'ok') : (t.alerts.includes(t.target) ? 'hit' : 'miss'), t.latencyMs == null ? '' : (t.latencyMs / 1000).toFixed(1)]);
  return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
}

// ---------- Private captions: speech to text on the phone (Whisper) ----------
// The microphone's sound is cut into utterances: from a little before someone starts talking to a pause
// after they stop (or 12 s at most), resampled to 16 kHz for the speech model.
export const ASR_RATE = 16000;
export function resampleTo16k(input, rate) {
  if (rate === ASR_RATE) return Float32Array.from(input);
  const ratio = rate / ASR_RATE, n = Math.floor(input.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // average the source samples that fall in this output sample (a simple low-pass)
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b && j < input.length; j++) s += input[j];
    out[i] = s / (Math.min(b, input.length) - a);
  }
  return out;
}
export class SpeechSegmenter {
  // startRatio 2 and minLevel 0.004 (were 3 and 0.012): a voice across the room was too quiet to count as talking,
  // so private captions wrote nothing. In the accuracy lab's clips at 1/5 volume this hears 20 of 20 (was 15), at
  // 1/16 volume 12 of 20 (was 0), and steady fan noise still starts nothing.
  constructor({ startRatio = 2, minLevel = 0.004, endSilence = 0.7, maxSeconds = 12, minSpeech = 0.35, preRoll = 0.5 } = {}) {
    Object.assign(this, { startRatio, minLevel, endSilence, maxSeconds, minSpeech, preRoll });
    this.floor = 0.004; this.levels = []; this.reset();
  }
  reset() { this.chunks = []; this.len = 0; this.pre = []; this.preLen = 0; this.talking = false; this.speech = 0; this.quiet = 0; this.peak = 0; }
  get threshold() { return Math.max(this.minLevel, this.floor * this.startRatio); }
  // block: one channel of microphone samples at `rate`. Returns a finished utterance or null.
  push(block, rate) {
    const x = resampleTo16k(block, rate);
    if (!x.length) return null;
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
    const rms = Math.sqrt(sum / x.length), secs = x.length / ASR_RATE;
    // The last 3 seconds of loudness. Talking always dips between words; if "talking" has gone 3 seconds
    // without a single dip, it's a steady noise (a fridge, traffic, a fan close by), so that becomes the room's
    // level. Before Dec 27 such a noise could start "talking" and hold it on for good: private captions then
    // wrote nothing, or wrote it seconds late.
    const lv = this.levels; lv.push({ rms: Math.max(rms, 0.0005), secs });
    let span = 0; for (let i = lv.length - 1; i >= 0; i--) { span += lv[i].secs; if (span > 3) { lv.splice(0, i); break; } }
    if (this.talking && span > 3) {
      const low = lv.map(v => v.rms).sort((p, q) => p - q)[Math.floor(lv.length * 0.2)]; // the quietest fifth of it
      if (low > this.threshold) this.floor = low;
    }
    const loud = rms > this.threshold;
    if (!this.talking) {
      // the room's quiet level drifts slowly while nobody is talking
      this.floor = loud ? this.floor : this.floor * 0.95 + Math.max(rms, 0.0005) * 0.05;
      this.pre.push(x); this.preLen += x.length;
      while (this.preLen - this.pre[0].length > this.preRoll * ASR_RATE) this.preLen -= this.pre.shift().length;
      if (!loud) return null;
      this.talking = true; this.chunks = this.pre; this.len = this.preLen; this.pre = []; this.preLen = 0;
      this.speech = secs; this.quiet = 0;
      return null;
    }
    this.chunks.push(x); this.len += x.length;
    // talking is over once it drops well under how loud this voice was, even if loud noise goes on
    this.peak = Math.max(this.peak || 0, rms);
    if (loud && rms > this.peak * 0.2) { this.speech += secs; this.quiet = 0; } else this.quiet += secs;
    if (this.quiet >= this.endSilence || this.len >= this.maxSeconds * ASR_RATE) return this.cut();
    return null;
  }
  cut() {
    const enough = this.speech >= this.minSpeech;
    const out = new Float32Array(this.len);
    let o = 0;
    for (const c of this.chunks) { out.set(c, o); o += c.length; }
    this.reset();
    return enough ? { samples: out, seconds: out.length / ASR_RATE } : null;
  }
  flush() { return this.talking ? this.cut() : null; }
}
// A quiet or far-away voice is made louder before Whisper hears it (up to 20 times), without clipping.
export function normalizeSpeech(x, { target = 0.08, maxGain = 20, peak = 0.95 } = {}) {
  let e = 0, pk = 0;
  for (let i = 0; i < x.length; i++) { e += x[i] * x[i]; pk = Math.max(pk, Math.abs(x[i])); }
  const rms = Math.sqrt(e / (x.length || 1));
  if (!rms || !pk) return x;
  const g = Math.min(maxGain, target / rms, peak / pk);
  if (g <= 1.05) return x;
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] * g;
  return out;
}
// Whisper sometimes writes things nobody said, mostly on noise or silence. Those never become captions.
const ASR_JUNK = /^(thank you\.?|thanks for watching!?|you|bye\.?|\.+|subtitles by.*|please subscribe.*)$/i;
export function cleanAsrText(text) {
  let t = String(text || '').replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || ASR_JUNK.test(t)) return '';
  // a phrase said three or more times in a row is a model loop ("we know that we know that..."): keep it once,
  // wherever it starts, and drop the cut-off piece a loop usually ends with
  const words = t.split(' ');
  const key = w => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
  const out = [];
  for (let i = 0; i < words.length;) {
    let cut = 0;
    for (let n = 1; n <= 8 && !cut; n++) {
      const g = words.slice(i, i + n).map(key).join(' ');
      let reps = 1;
      while (i + (reps + 1) * n <= words.length && words.slice(i + reps * n, i + (reps + 1) * n).map(key).join(' ') === g) reps++;
      if (reps >= (n === 1 ? 4 : 3)) {
        out.push(...words.slice(i, i + n));
        cut = reps * n;
        // a few words left that only begin the phrase again: the loop was cut off there
        const rest = words.slice(i + cut).map(key).join(' ');
        if (rest && g.startsWith(rest)) cut = words.length - i;
      }
    }
    if (cut) i += cut; else out.push(words[i++]);
  }
  t = out.join(' ');
  return /\p{L}|\p{N}/u.test(t) ? t : '';
}
// Which model to use: the English-only one is more accurate for English; others need the multilingual one.
// size: 'tiny' (fast, about 40 MB) or 'base' (more accurate, about 80 MB)
export function asrModelFor(lang, size = 'tiny') {
  const english = /^en/i.test(lang || 'en');
  const s = size === 'base' ? 'base' : 'tiny';
  return { model: `onnx-community/whisper-${s}${english ? '.en' : ''}`, language: english ? null : languageName(lang) };
}
// Whisper's names for the languages it knows (99 of them); a language it doesn't know is detected from the speech
const LANG_NAMES = { af: 'afrikaans', am: 'amharic', ar: 'arabic', az: 'azerbaijani', bg: 'bulgarian', bn: 'bengali', bs: 'bosnian', ca: 'catalan',
  cs: 'czech', cy: 'welsh', da: 'danish', de: 'german', el: 'greek', es: 'spanish', et: 'estonian', eu: 'basque', fa: 'persian', fi: 'finnish',
  fil: 'tagalog', fr: 'french', gl: 'galician', gu: 'gujarati', he: 'hebrew', hi: 'hindi', hr: 'croatian', hu: 'hungarian', hy: 'armenian',
  id: 'indonesian', is: 'icelandic', it: 'italian', ja: 'japanese', jv: 'javanese', ka: 'georgian', kk: 'kazakh', km: 'khmer', kn: 'kannada',
  ko: 'korean', lo: 'lao', lt: 'lithuanian', lv: 'latvian', mk: 'macedonian', ml: 'malayalam', mn: 'mongolian', mr: 'marathi', ms: 'malay',
  my: 'myanmar', ne: 'nepali', nl: 'dutch', nb: 'norwegian', no: 'norwegian', pa: 'punjabi', pl: 'polish', pt: 'portuguese', ro: 'romanian',
  ru: 'russian', si: 'sinhala', sk: 'slovak', sl: 'slovenian', sq: 'albanian', sr: 'serbian', su: 'sundanese', sv: 'swedish', sw: 'swahili',
  ta: 'tamil', te: 'telugu', th: 'thai', tr: 'turkish', uk: 'ukrainian', ur: 'urdu', uz: 'uzbek', vi: 'vietnamese', yue: 'cantonese', zh: 'chinese' };
function languageName(lang) { return LANG_NAMES[String(lang).split('-')[0].toLowerCase()] || null; }

// ---------- Catch me up: a short recap of the conversation ----------
const STOP = new Set(('a an the and or but so if then than that this these those to of in on at for with from by about as into is are was were be been being am ' +
  'i you he she it we they me him her us them my your his its our their mine yours what which who whom whose when where why how ' +
  'do does did done have has had will would can could should may might must shall not no yes ok okay oh um uh like just really very ' +
  'there here up down out over again also too all any some more most much many one two get got go going gonna wanna know think yeah well ' +
  "i'm you're it's that's don't can't won't i'll we're they're let's").split(' '));
const PLAN_RE = /\b(\d{1,2}(:\d{2})?\s?(am|pm|a\.m\.|p\.m\.)|\d{1,2}:\d{2}|o'?clock|noon|midnight|today|tonight|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|this week|weekend|morning|afternoon|evening|deadline|due|meet|meeting|appointment|bring|remember|don't forget|homework|test|quiz|room \w+|\$\d+|\d+ dollars)\b/i;
const words = s => String(s).toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
// lines: [{ text, at, voice?, from?, you?, tag? }]. names: the user's own names (for "asked you").
export function recap(lines, { names = [], who = l => l.from || null, max = 4 } = {}) {
  const talk = lines.filter(l => !l.tag && !l.you && String(l.text).trim());
  if (!talk.length) return { count: 0, minutes: 0, points: [], questions: [], plans: [], people: [] };
  const freq = new Map();
  for (const l of talk) for (const w of new Set(words(l.text))) if (!STOP.has(w) && w.length > 2) freq.set(w, (freq.get(w) || 0) + 1);
  const mine = names.map(n => String(n).toLowerCase()).filter(Boolean);
  const scored = talk.map((l, i) => {
    const ws = words(l.text).filter(w => !STOP.has(w) && w.length > 2);
    // a line matters when its words keep coming up in the conversation; very short lines matter less
    const s = ws.reduce((a, w) => a + Math.log(1 + (freq.get(w) || 0)), 0) / Math.sqrt(Math.max(4, ws.length));
    return { l, i, n: ws.length, s: s + (PLAN_RE.test(l.text) ? 0.6 : 0) + (ws.length < 3 ? -1 : 0) };
  });
  const questions = talk.filter(l => /\?\s*$/.test(l.text) || mine.some(n => words(l.text).includes(n) && /\b(you|can|could|will|would|do|did|are)\b/i.test(l.text)));
  const plans = talk.filter(l => PLAN_RE.test(l.text) && !questions.includes(l));
  const used = new Set([...questions, ...plans]);
  const points = scored.filter(x => !used.has(x.l) && x.n >= 2).sort((a, b) => b.s - a.s).slice(0, max).sort((a, b) => a.i - b.i).map(x => x.l);
  const people = new Map();
  for (const l of talk) { const w = who(l); if (w) people.set(w, (people.get(w) || 0) + 1); }
  const span = talk[talk.length - 1].at - talk[0].at;
  return {
    count: talk.length, minutes: Math.max(1, Math.round(span / 60000)),
    points, questions: questions.slice(-max), plans: plans.slice(-max),
    people: [...people].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    topics: [...freq].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w),
  };
}
export function recapText(r, who = l => l.from || '') {
  if (!r.count) return 'Nothing has been said yet.';
  const line = l => `- ${who(l) ? who(l) + ': ' : ''}${l.text}`;
  const out = [`${r.count} lines in about ${r.minutes} min.`];
  if (r.people.length) out.push('Who talked: ' + r.people.map(p => `${p.name} (${p.n})`).join(', '));
  if (r.topics && r.topics.length) out.push('Talked about: ' + r.topics.join(', '));
  if (r.questions.length) out.push('', 'Questions:', ...r.questions.map(line));
  if (r.plans.length) out.push('', 'Plans, times and things to remember:', ...r.plans.map(line));
  if (r.points.length) out.push('', 'Main points:', ...r.points.map(line));
  return out.join('\n');
}

// ---------- Link phones: captions from other people's phones ----------
// A short code people can read out or type: no look-alike letters (0/O, 1/I/L).
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeRoomCode(rand = Math.random) {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_ABC[Math.floor(rand() * CODE_ABC.length)];
  return c;
}
export function parseRoomCode(text) {
  const c = String(text || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^A-Z0-9]/g, '');
  return c.length === 6 && [...c].every(ch => CODE_ABC.includes(ch)) ? c : null;
}
// Phones in one room hear each other's talkers too. A line that another phone already
// caught (same words, a few seconds apart) is the same speech: keep the clearer copy only.
export function sameSpeech(a, b) {
  const wa = words(a), wb = words(b);
  if (!wa.length || !wb.length) return false;
  const A = new Set(wa), B = new Set(wb);
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.6 && Math.min(A.size, B.size) / Math.max(A.size, B.size) >= 0.4;
}
// recent: lines on this screen. incoming: { text, at, level } from a linked phone.
// Returns 'show' (new speech), 'replace' (the same speech, heard better by the other phone) or 'skip'.
export function roomLineAction(recent, incoming, windowMs = 6000) {
  const twin = [...recent].reverse().find(l => !l.tag && !l.you && Math.abs(l.at - incoming.at) < windowMs && sameSpeech(l.text, incoming.text));
  if (!twin) return { action: 'show' };
  if (twin.from) return { action: 'skip', twin };
  // the phone next to the talker hears them louder, and usually gets the words right
  return (incoming.level || 0) > (twin.level || 0) ? { action: 'replace', twin } : { action: 'skip', twin };
}

// ---------- Accuracy lab (accuracy.html): measure the AI on known recordings ----------
// Word error rate: the fewest word swaps, missing words and extra words that turn what was heard
// into what was said, divided by the number of words said. Numbers written as digits count as words.
const NUM_WORDS = { '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten', '12': 'twelve' };
export function evalWords(text) {
  return String(text || '').split(/[\s\-]+/).map(normalize).filter(Boolean).map(w => NUM_WORDS[w] || w);
}
export function wordErrors(said, heard) {
  const r = evalWords(said), h = evalWords(heard);
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...new Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++) {
    for (let j = 1; j <= h.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
    }
  }
  const errors = d[r.length][h.length];
  return { errors, words: r.length, wer: r.length ? errors / r.length : 0 };
}

// Lays noise under speech so the speech is snrDb louder than the noise (0 dB: just as loud).
export function mixAtSnr(speech, noise, snrDb) {
  const rms = x => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / Math.max(1, x.length)) || 1e-9;
  const gain = rms(speech) / (rms(noise) * Math.pow(10, snrDb / 20));
  const out = new Float32Array(speech.length);
  for (let i = 0; i < speech.length; i++) out[i] = speech[i] + noise[i % noise.length] * gain;
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.99) for (let i = 0; i < out.length; i++) out[i] *= 0.99 / peak;
  return out;
}

export const EVAL_CONDITIONS = [
  { id: 'quiet', label: 'Quiet room', snr: null },
  { id: 'noise', label: 'Fan or traffic noise', snr: 10, noise: 'pink' },
  { id: 'crowd', label: 'Other people talking', snr: 5, noise: 'babble' },
];

// rows: { voice, cond, errors, words, ms, seconds } → word accuracy (1 - WER, %) overall, by room and by voice
export function summarizeAccuracy(rows, voices = []) {
  const acc = xs => { const w = xs.reduce((a, r) => a + r.words, 0); return w ? Math.max(0, Math.round((1 - xs.reduce((a, r) => a + r.errors, 0) / w) * 100)) : null; };
  const group = (key, ids) => ids.map(id => { const xs = rows.filter(r => r[key] === id); return { id, n: xs.length, accuracy: acc(xs) }; }).filter(g => g.n);
  const byCond = group('cond', EVAL_CONDITIONS.map(c => c.id)).map(g => ({ ...g, label: EVAL_CONDITIONS.find(c => c.id === g.id).label }));
  const voiceIds = [...new Set([...voices.map(v => v.id), ...rows.map(r => r.voice)])];
  const byVoice = group('voice', voiceIds).map(g => ({ ...g, label: (voices.find(v => v.id === g.id) || {}).label || g.id }));
  const ranked = byVoice.filter(v => v.accuracy !== null).sort((a, b) => b.accuracy - a.accuracy);
  const gap = ranked.length >= 2 ? { best: ranked[0], worst: ranked[ranked.length - 1], points: ranked[0].accuracy - ranked[ranked.length - 1].accuracy } : null;
  const timed = rows.filter(r => r.ms > 0);
  const median = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  return {
    n: rows.length, accuracy: acc(rows), byCond, byVoice, gap,
    delayMs: median(timed.map(r => r.ms)) === null ? null : Math.round(median(timed.map(r => r.ms))),
    speed: timed.length ? Math.round(timed.reduce((a, r) => a + r.seconds, 0) / (timed.reduce((a, r) => a + r.ms, 0) / 1000) * 10) / 10 : null,
  };
}

// Sound-alert trials: { target: 'alarm' | ... | 'none', fired: [types], seconds }
export function summarizeAlerts(trials) {
  const pos = trials.filter(t => t.target !== 'none'), neg = trials.filter(t => t.target === 'none');
  const byType = {};
  for (const t of pos) { const b = byType[t.target] || (byType[t.target] = { n: 0, caught: 0 }); b.n++; if (t.fired.includes(t.target)) b.caught++; }
  const wrong = pos.filter(t => t.fired.some(f => f !== t.target)).length;
  const falseAlerts = neg.reduce((a, t) => a + t.fired.length, 0);
  const negSeconds = neg.reduce((a, t) => a + (t.seconds || 0), 0);
  return {
    caught: pos.filter(t => t.fired.includes(t.target)).length, positives: pos.length,
    catchRate: pos.length ? Math.round(pos.filter(t => t.fired.includes(t.target)).length / pos.length * 100) : null,
    byType, wrongType: wrong, falseAlerts, negatives: neg.length, negMinutes: Math.round(negSeconds / 6) / 10,
  };
}
export function accuracyCSV(rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return ['kind,voice,room,said,heard,errors,words,ms,seconds,target,fired',
    ...rows.map(r => [r.kind || 'caption', r.voice, r.cond, q(r.said), q(r.heard), r.errors, r.words, r.ms, r.seconds, r.target, q((r.fired || []).join(' '))].map(v => v ?? '').join(','))].join('\n');
}

// ---------- Translate captions ----------
// Only when the two languages differ: 'en-US' and 'en' are the same language.
// 'en-US' → 'en', 'fil-PH' → 'fil'; Chinese in traditional characters stays 'zh-Hant'
export function baseLang(tag) {
  const t = String(tag || '');
  if (/^zh-(TW|HK|MO|Hant)/i.test(t)) return 'zh-Hant';
  if (/^yue/i.test(t)) return 'zh-Hant';
  return t.split('-')[0].toLowerCase();
}
export function needsTranslation(from, to) { return !!to && baseLang(from) !== baseLang(to); }

// ---------- Automatic training ----------
// While it listens (only after the person agrees), the built-in sound AI names every half second, and that
// name becomes the label: the person doesn't have to record each sound by hand. It learns what actually
// happens in those minutes: your talking, your TV, your fan, and your doorbell if it rings meanwhile.
const AUTO_GROUPS = [
  // [lab type, YAMNet names, minimum score]
  ['Smoke or fire alarm', SOUND_TYPES.alarm.labels, 0.5],
  ['Siren or car horn', SOUND_TYPES.siren.labels, 0.5],
  ['Glass breaking', SOUND_TYPES.glass.labels, 0.5],
  ['Doorbell or knock', SOUND_TYPES.doorbell.labels, 0.5],
  ['Baby crying', SOUND_TYPES.baby.labels, 0.5],
  ['Phone ringing', SOUND_TYPES.phone.labels, 0.5],
  ['Dog barking', SOUND_TYPES.dog.labels, 0.5],
  ['Water running', SOUND_TYPES.water.labels, 0.5],
  [TALKING, ['Speech', 'Conversation', 'Narration, monologue', 'Male speech, man speaking', 'Female speech, woman speaking', 'Child speech, kid speaking'], 0.6],
  ['Laughter', AMBIENT.laughter.labels, 0.5],
  ['Applause', AMBIENT.applause.labels, 0.5],
  ['Singing', AMBIENT.singing.labels, 0.5],
  ['Crying', AMBIENT.crying.labels, 0.5],
  ['Coughing', AMBIENT.coughing.labels, 0.5],
  ['TV or music', ['Television', 'Radio', 'Music', 'Pop music', 'Background music'], 0.4],
  ['Fan or air conditioning', ['Mechanical fan', 'Air conditioning'], 0.35],
  ['Kitchen and dishes', ['Dishes, pots, and pans', 'Cutlery, silverware', 'Chopping (food)', 'Frying (food)', 'Microwave oven', 'Boiling'], 0.35],
  ['Traffic or outside', ['Vehicle', 'Car', 'Traffic noise, roadway noise', 'Motor vehicle (road)', 'Bus', 'Truck', 'Outside, urban or manmade', 'Wind', 'Rain', 'Bird'], 0.35],
  ['Typing or touching the phone', ['Typing', 'Computer keyboard', 'Tap'], 0.35],
  ['Footsteps and doors', ['Walk, footsteps', 'Door', 'Slam', 'Sliding door', 'Cupboard open or close', 'Drawer open or close'], 0.35],
  ['Running appliance', ['Washing machine', 'Dishwasher', 'Hair dryer', 'Vacuum cleaner', 'Blender', 'Hum', 'Mains hum', 'Mechanisms', 'Engine'], 0.35],
];
// categories: [{ name, score }] for one half second. Returns a lab type name, or null when it isn't sure.
export function autoLabel(categories) {
  let best = null, bestScore = 0, loudest = 0, silence = 0;
  const score = new Map();
  for (const c of categories || []) {
    const n = c.name || c.categoryName;
    if (!n) continue;
    if (c.score > (score.get(n) || 0)) score.set(n, c.score);
    if (n === 'Silence') silence = c.score; else loudest = Math.max(loudest, c.score);
  }
  for (const [type, names, min] of AUTO_GROUPS) {
    for (const n of names) {
      const s = score.get(n) || 0;
      if (s >= min && s > bestScore) { best = type; bestScore = s; }
    }
  }
  if (best) return best;
  if (silence >= 0.5 || loudest < 0.2) return 'Quiet room';
  return null; // something it can't name: left out rather than guessed
}
// Turns what it heard (type -> frames) into recordings of about 8 seconds, so they train like recorded ones.
// A type needs at least `min` half-seconds (3 seconds) to be used; each kept type gives 2 or more recordings.
export function autoRecordings(buckets, { min = 6, size = 16 } = {}) {
  const out = [];
  for (const [cls, frames] of Object.entries(buckets)) {
    if (frames.length < min) continue;
    const parts = Math.max(2, Math.ceil(frames.length / size));
    const per = Math.ceil(frames.length / parts);
    for (let i = 0; i < frames.length; i += per) out.push({ cls, frames: frames.slice(i, i + per), auto: true });
  }
  return out;
}

// ---------- Plain English (for people whose first language is sign language) ----------
// English idioms say something other than their words, which is hard when English is your second language.
// When a caption has one, its meaning is shown next to it. Hard words get a simpler word in brackets.
export const IDIOMS = [
  ['piece of cake', 'easy'], ['break a leg', 'good luck'], ['hit the books', 'study'], ['hit the sack', 'go to bed'],
  ['call it a day', 'stop working for today'], ['under the weather', 'a little sick'], ['on the same page', 'agreeing, understanding the same thing'],
  ['get the ball rolling', 'start'], ['the ball is in your court', 'it is your decision now'], ['beat around the bush', 'avoid saying it directly'],
  ['cut to the chase', 'get to the point'], ['bite the bullet', 'do the hard thing'], ['spill the beans', 'tell the secret'],
  ['let the cat out of the bag', 'tell the secret'], ['once in a blue moon', 'very rarely'], ['a blessing in disguise', 'a good thing that looked bad at first'],
  ['cost an arm and a leg', 'very expensive'], ['costs an arm and a leg', 'very expensive'], ['in the same boat', 'in the same situation'],
  ['hang in there', "don't give up"], ['keep an eye on', 'watch'], ['keep me posted', 'tell me what happens'], ['keep you posted', 'tell you what happens'],
  ['pull your leg', 'joke with you'], ['pulling your leg', 'joking with you'], ['pulling my leg', 'joking with me'], ['no big deal', 'not important'],
  ['up in the air', 'not decided yet'], ['on thin ice', 'in a risky situation'], ['the last straw', 'the last problem I can accept'],
  ['sit tight', 'wait'], ['hold your horses', 'wait, slow down'], ['touch base', 'talk briefly'], ['heads up', 'a warning'],
  ['give me a heads up', 'tell me before'], ['ballpark figure', 'rough number'], ['in a nutshell', 'in short'], ['get the hang of', 'learn how to do'],
  ['by the skin of my teeth', 'only just'], ['on the fence', 'not decided'], ['cold feet', 'scared to do it'], ['out of the blue', 'suddenly, unexpectedly'],
  ['run out of', 'have no more'], ['figure it out', 'find the answer'], ['figure out', 'find the answer to'], ['look into it', 'find out more'],
  ['wrap up', 'finish'], ['wrap it up', 'finish'], ['catch up', 'talk about news / reach the same point'], ['drop by', 'visit'], ['swing by', 'visit'],
  ['what\'s up', 'hello, how are you'], ['how\'s it going', 'how are you'], ['my bad', 'sorry, my mistake'], ['no worries', "it's OK"],
  ['bear with me', 'please wait'], ['rain check', 'do it another time'], ['take a rain check', 'do it another time'], ['play it by ear', 'decide later'],
  ['get out of hand', 'become hard to control'], ['call the shots', 'make the decisions'], ['over the moon', 'very happy'], ['down in the dumps', 'sad'],
  ['see eye to eye', 'agree'], ['the elephant in the room', 'the obvious problem nobody talks about'], ['burn the midnight oil', 'work late at night'],
  ['a dime a dozen', 'very common'], ['beat the clock', 'finish in time'], ['back to square one', 'start again'], ['go the extra mile', 'do more than needed'],
  ['jump the gun', 'start too early'], ['miss the boat', 'miss the chance'], ['speak of the devil', 'here is the person we were talking about'],
  ['time flies', 'time passes fast'], ['kill two birds with one stone', 'do two things at once'], ['better late than never', 'late is better than not at all'],
  ['it\'s not rocket science', "it's not hard"], ['all ears', 'listening carefully'], ['shoot me a text', 'text me'], ['shoot me an email', 'email me'],
  ['ring a bell', 'sound familiar'], ['rings a bell', 'sounds familiar'], ['on the house', 'free'],
];
export const SIMPLE_WORDS = {
  approximately: 'about', utilize: 'use', utilise: 'use', commence: 'start', terminate: 'end', purchase: 'buy', assist: 'help',
  assistance: 'help', require: 'need', requires: 'needs', required: 'needed', sufficient: 'enough', additional: 'more', numerous: 'many',
  obtain: 'get', prior: 'before', subsequently: 'later', regarding: 'about', concerning: 'about', postpone: 'move later', postponed: 'moved later',
  reschedule: 'change the time', rescheduled: 'changed the time', mandatory: 'required', optional: 'you can choose', eligible: 'allowed',
  deadline: 'last day', prescription: 'medicine order', dosage: 'how much medicine', appointment: 'meeting time',
  physician: 'doctor', pharmacy: 'drugstore', allergic: 'body reacts badly to', symptoms: 'signs of sickness', diagnosis: 'what the illness is',
  immediately: 'now', momentarily: 'in a moment', currently: 'now', frequently: 'often', occasionally: 'sometimes', initially: 'at first',
  nevertheless: 'but', however: 'but', therefore: 'so', furthermore: 'also', consequently: 'so', regardless: 'anyway', whereas: 'but',
  facilitate: 'help', implement: 'do', demonstrate: 'show', indicate: 'show', inquire: 'ask', notify: 'tell', permit: 'allow', proceed: 'go on',
  evacuate: 'leave the building', evacuation: 'leaving the building', boarding: 'getting on', delayed: 'late',
  cancelled: 'stopped, will not happen', canceled: 'stopped, will not happen', refund: 'money back', receipt: 'paper that shows you paid',
};
const IDIOM_RX = IDIOMS.map(([phrase, means]) => ({ phrase, means, rx: new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]")}\\b`, 'i') }));
// → { notes: [{ phrase, means }], words: [{ word, simple }] }: what to explain for one caption line
export function plainEnglish(text) {
  const s = String(text || '');
  const notes = [], seen = new Set();
  for (const i of IDIOM_RX) if (i.rx.test(s)) {
    // a longer idiom already covers a shorter one ("take a rain check" / "rain check")
    if (notes.some(n => n.phrase.includes(i.phrase))) continue;
    for (let k = notes.length - 1; k >= 0; k--) if (i.phrase.includes(notes[k].phrase)) { seen.delete(notes[k].means); notes.splice(k, 1); }
    if (seen.has(i.means)) continue;
    notes.push({ phrase: i.phrase, means: i.means }); seen.add(i.means);
  }
  const words = [], have = new Set();
  for (const w of s.toLowerCase().match(/[a-z]+/g) || []) if (SIMPLE_WORDS[w] && !have.has(w)) { have.add(w); words.push({ word: w, simple: SIMPLE_WORDS[w] }); }
  return { notes, words };
}

// ---------- Text 911 ----------
export function emergencyTextLink(title, at, number = '911') {
  const body = `I am Deaf / hard of hearing and can't call. My phone heard: ${title} at ${timeLabel(at)}. I need help. My address is: `;
  return `sms:${number}?&body=${encodeURIComponent(body)}`;
}


// ---------- Words to know: names and class words the captions should get right ----------
// Speech recognition doesn't know "Jayden" or "photosynthesis" the way your class does. After each line,
// words (or two or three words in a row) that sound and look almost the same as a word to know are
// swapped for it: "Jaden" -> "Jayden", "photo synthesis" -> "photosynthesis". Everyday words are left
// alone, so a name never replaces "price" or "mason jar".
const COMMON_WORDS = new Set(('a about after again all also always am an and any are around as ask at away back be because been '
  + 'before best better big bit both bring but by call came can car case cause class come could day did do does done down each '
  + 'end even every eye far feel few find fine first for from gave get give go going good got great had hand has have he head '
  + 'hear heard help her here him his home hope how i if in into is it its just keep kind know last late left less let life like '
  + 'line little long look lot made make man many may me mean might mind more most much must my name need never new next nice no '
  + 'not now of off oh ok okay old on once one only or other our out over own page part people place play please point price '
  + 'put read real really right room said same saw say see seen she should show side since so some soon start still such sure '
  + 'take talk tell than thank thanks that the their them then there these they thing think this those though thought three '
  + 'through time to today told too took two under until up us use very wait want was way we week well went were what when '
  + 'where which while who why will with word work would yeah year yes yet you your sound found round ground mason ready '
  + 'bread trade grade great late wait weight eight paper park mark bark dark marker parker ever never clever '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december').split(' '));
const lettersOf = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
// a rough "sounds like" key: first letter, then consonant sounds
export function soundKey(word) {
  let w = lettersOf(word).replace(/[0-9]/g, '');
  if (!w) return '';
  w = w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/z/g, 's').replace(/dg/g, 'j').replace(/gh/g, '').replace(/y/g, 'i');
  const first = /[aeiou]/.test(w[0]) ? 'a' : w[0];
  const rest = w.slice(1).replace(/[aeiouhw]/g, '').replace(/(.)\1+/g, '$1');
  return (first + rest).replace(/(.)\1+/g, '$1');
}
export function wordsToKnowList(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,\n;]/);
  const out = [];
  for (const w of raw) { const t = String(w).trim().replace(/\s+/g, ' ').slice(0, 40); if (t && lettersOf(t).length >= 2 && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t); }
  return out.slice(0, 200);
}
function nearEnough(heard, known) {
  const a = lettersOf(heard), b = lettersOf(known);
  if (a === b) return true;
  if (b.length < 4 || a.length < 3) return false;
  const d = editDistance(a, b), allow = b.length >= 12 ? 3 : b.length >= 8 ? 2 : 1;
  if (d <= allow && (a[0] === b[0] || soundKey(a) === soundKey(b))) return true;
  return soundKey(a) === soundKey(b) && Math.abs(a.length - b.length) <= 2 && d <= allow + 1;
}
// text: one caption line. words: the user's words to know. Returns the fixed line.
export function fixWords(text, words) {
  const known = wordsToKnowList(words);
  if (!text || !known.length) return text;
  const toks = [...String(text).matchAll(/[A-Za-z0-9][A-Za-z0-9'’]*/g)].map(m => ({ w: m[0], s: m.index, e: m.index + m[0].length }));
  const out = [];
  let i = 0;
  while (i < toks.length) {
    let hit = null;
    for (let span = 3; span >= 1 && !hit; span--) {
      if (i + span > toks.length) continue;
      const group = toks.slice(i, i + span);
      // only join words that are next to each other (a space or a hyphen between them)
      if (group.some((t, k) => k && !/^[\s-]+$/.test(text.slice(group[k - 1].e, t.s)))) continue;
      const heard = group.map(t => t.w).join(' ');
      for (const k of known) {
        const kTokens = k.split(/[\s-]+/).length;
        if (span > kTokens + 1) continue;
        const exact = lettersOf(heard) === lettersOf(k);
        if (exact ? heard === k : (span === 1 && COMMON_WORDS.has(heard.toLowerCase())) || !nearEnough(heard, k)) continue;
        // an exact match in different case: only fix names (capitalised words to know) and joined-up words
        if (exact && span === 1 && k === k.toLowerCase()) continue;
        hit = { span, word: k, s: group[0].s, e: group[span - 1].e };
        break;
      }
    }
    if (hit) { out.push(hit); i += hit.span; } else i++;
  }
  let res = '', at = 0;
  for (const h of out) { res += text.slice(at, h.s) + h.word; at = h.e; }
  return res + text.slice(at);
}
// The words that changed when a person corrected a caption: these become words to know.
export function newWordsIn(before, after) {
  const had = new Set((String(before).toLowerCase().match(/[a-z0-9'’]+/g) || []));
  const out = [];
  for (const w of String(after).match(/[A-Za-z0-9][A-Za-z0-9'’]*/g) || []) {
    if (!had.has(w.toLowerCase()) && w.length >= 3 && !COMMON_WORDS.has(w.toLowerCase()) && !out.includes(w)) out.push(w);
  }
  return out;
}

// ---------- Beeping alarms: smoke alarms, carbon monoxide alarms, alarm clocks ----------
// Smoke and CO alarms beep one clear high tone (about 2 to 4 kHz) on and off: three beeps and a pause
// (T3), or four (T4). The sound AI sometimes misses them, so this listens for exactly that: one strong,
// narrow tone in that range that keeps switching on and off at the same pitch. It needs no download,
// so it also works when the sound AI can't load.
function fftPower(x) {
  const n = x.length, re = Float64Array.from(x), im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  const p = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
  return p;
}
// One window (about a second) of sound: is an alarm beeping in it? Returns { beeping, hz }.
export function beepWindow(samples, rate, { lowHz = 1700, highHz = 4600, square = false } = {}) {
  let n = 256;
  while (n < rate * 0.03) n <<= 1;
  const hop = n >> 1, hann = new Float64Array(n);
  for (let i = 0; i < n; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
  const binHz = rate / n, lo = Math.max(2, Math.floor(lowHz / binHz)), hi = Math.min(n / 2 - 3, Math.ceil(highHz / binHz));
  const frames = [];
  const buf = new Float64Array(n);
  for (let s = 0; s + n <= samples.length; s += hop) {
    let e = 0;
    for (let i = 0; i < n; i++) { const v = samples[s + i]; buf[i] = v * hann[i]; e += v * v; }
    const rms = Math.sqrt(e / n);
    const p = fftPower(buf);
    let total = 0, band = 0, k0 = lo;
    for (let k = 2; k < n / 2; k++) total += p[k];
    for (let k = lo; k <= hi; k++) { band += p[k]; if (p[k] > p[k0]) k0 = k; }
    let peak = 0;
    for (let k = k0 - 2; k <= k0 + 2; k++) peak += p[k];
    let on = rms > 0.002 && peak > 0.55 * band && peak > 0.3 * total;
    if (on && square) {
      // a low-tone alarm is a square wave: strong odd harmonics (3x, 5x) and almost no even ones (2x),
      // which voices and most instruments don't have
      const near = c => { let m = 0; for (let k = Math.round(c) - 2; k <= Math.round(c) + 2; k++) if (k > 0 && k < n / 2) m += p[k]; return m; };
      const h2 = near(2 * k0), h3 = near(3 * k0), h5 = near(5 * k0);
      on = h3 > 0.03 * peak && h5 > 0.01 * peak && h2 < 0.25 * h3;
    }
    frames.push({ on, k: k0, pow: e });
  }
  if (frames.length < 8) return { beeping: false, hz: 0 };
  const on = frames.filter(f => f.on);
  const frac = on.length / frames.length;
  let starts = 0;
  for (let i = 1; i < frames.length; i++) if (frames[i].on && !frames[i - 1].on) starts++;
  if (frames[0].on) starts++;
  const ks = on.map(f => f.k).sort((a, b) => a - b), mid = ks[ks.length >> 1] || 0;
  const steady = on.filter(f => Math.abs(f.k - mid) <= 2).length >= 0.7 * on.length;
  // beeping: on for part of the time (not a steady whistle), switched on at least twice or
  // beeping off once, always at the same pitch
  // an alarm's beep stays at one loudness until it stops; a clinking glass or a struck pan fades away
  const segs = [];
  for (let i = 0; i < frames.length; i++) {
    if (!frames[i].on) continue;
    let j = i; while (j + 1 < frames.length && frames[j + 1].on) j++;
    segs.push(frames.slice(i, j + 1)); i = j;
  }
  const long = segs.filter(g => g.length >= 4);
  const fades = g => {
    const v = g.slice(1, -1).map(f => f.pow), top = v.indexOf(Math.max(...v));
    let low = v[top];
    for (let i = top + 1; i < v.length; i++) { if (v[i] > low * 1.5) return false; low = Math.min(low, v[i]); }
    return low < v[top] / 4;
  };
  const flat = long.filter(g => !fades(g));
  // every beep about as loud as the others (one alarm), not a few clinks of different strengths
  const loudness = segs.map(g => g.reduce((a, f) => a + f.pow, 0) / g.length);
  const even = segs.length < 2 || Math.max(...loudness) <= 4 * Math.min(...loudness);
  const level = even && (long.length ? flat.length >= 1 && flat.length * 2 >= long.length : segs.length >= 2);
  const beeping = on.length >= 3 && frac >= 0.12 && frac <= 0.85 && starts >= 1 && frames.some(f => !f.on) && steady && level;
  return { beeping, hz: Math.round(mid * binHz) };
}
// Fires when 2 of the last 3 windows beep, like the other alerts, so one beep of a microwave doesn't.
// Also listens for low-tone alarms: the 520 Hz square-wave smoke alarms made for people who sleep deeply,
// are older or hard of hearing (required in sleeping rooms in some places). Lower tones are shared with
// voices and music, so these need 3 of the last 4 windows, all at the same pitch.
export class BeepDetector {
  constructor() { this.hist = []; this.low = []; }
  push(samples, rate) {
    const w = beepWindow(samples, rate);
    this.hist.push(w.beeping);
    if (this.hist.length > 3) this.hist.shift();
    const l = beepWindow(samples, rate, { lowHz: 400, highHz: 700, square: true });
    this.low.push(l.beeping ? l.hz : 0);
    if (this.low.length > 4) this.low.shift();
    const hz = this.low.filter(Boolean);
    const lowAlarm = hz.length >= 3 && Math.max(...hz) - Math.min(...hz) <= 70;
    return this.hist.filter(Boolean).length >= 2 || lowAlarm;
  }
  reset() { this.hist = []; this.low = []; }
}

// ---------- Knocking ----------
// The sound AI is weak at knocks: a knock is short, so it rarely scores "Knock" high in two windows
// in a row. This check listens for the pattern itself: 2 to 6 sharp taps (a jump in loudness that dies
// away fast), 0.1 to 0.7 s apart, as one short burst with quiet before and after. Footsteps and typing
// keep going, so they don't make a burst. The app also checks the sound AI doesn't hear talking.
// band: listen to the low sound a door makes (60-900 Hz); early: say it at the 3rd quick, booming knock instead of
// waiting for the knocking to stop; quietAfter 0.45 s (was 0.6) for "knock knock", longer if the gaps were long.
// On 72 made-up door knocks (near and through a closed door; quiet, fan, TV): 65 caught (was 55), said 0.77 s
// after the first knock (was 1.2 s), and false bursts on talking, typing, steps and music fell from 11 of 29 to 5.
// minLevel 0.002 (was 0.004, Dec 27): with the mic's auto volume off, knocks from another room are quieter; at 0.3x volume
// through a closed door in a quiet room, 12 of 12 caught (was 7), with no more false bursts.
const KNOCK = { frameMs: 10, rise: 3.5, jump: 2, decay: 0.4, decayMs: 80, settle: 0.5, settleMs: 90, gapMin: 0.1, gapMax: 0.7, quietBefore: 0.8, quietAfter: 0.45, minLevel: 0.002, band: [60, 900], early: 3, earlyGap: 0.45, earlyBoom: 0.015 };
export class KnockDetector {
  constructor(opts = {}) { this.k = { ...KNOCK, ...opts }; this.reset(); }
  reset() { this.t = 0; this.acc = 0; this.n = 0; this.env = []; this.onsets = []; this.pending = null; this.used = -1; this.burstSaid = -1; this.lp = this.lp2 = this.hp = 0; }
  // samples: one block from the microphone. Returns { knocks, strength } when a burst of knocks just ended, else null.
  push(samples, rate) {
    const fl = Math.max(1, Math.round(rate * this.k.frameMs / 1000));
    let out = null;
    // optional: listen only to the low band a door's knock lives in (about 60 to 900 Hz), where a fan or hiss is weaker
    const band = this.k.band, aL = band ? 1 - Math.exp(-2 * Math.PI * band[1] / rate) : 0, aH = band ? 1 - Math.exp(-2 * Math.PI * band[0] / rate) : 0;
    for (let i = 0; i < samples.length; i++) {
      let x = samples[i];
      if (band) { this.lp = (this.lp || 0) + aL * (x - (this.lp || 0)); this.lp2 = (this.lp2 || 0) + aL * (this.lp - (this.lp2 || 0)); this.hp = (this.hp || 0) + aH * (this.lp2 - (this.hp || 0)); x = this.lp2 - this.hp; }
      this.acc += x * x; this.n++;
      if (this.n < fl) continue;
      const e = Math.sqrt(this.acc / this.n); this.acc = 0; this.n = 0;
      this.t += this.k.frameMs / 1000;
      this.frame(e);
      const r = this.check();
      if (r) out = r;
    }
    return out;
  }
  frame(e) {
    const env = this.env;
    // waiting to see if the last jump dies away fast (a tap) or keeps going (a voice, music, a bang that rings)
    if (this.pending) {
      const p = this.pending, age = this.t - p.t;
      if (!p.fell) {
        if (e <= p.peak * this.k.decay) { p.fell = true; p.dur = age; }
        else if (age > this.k.decayMs / 1000) this.pending = null; // kept going: a voice or music, not a tap
        else p.peak = Math.max(p.peak, e);
      } else if (e > p.peak * this.k.settle) this.pending = null; // came back up: a word, not a knock
      else if (age >= this.k.settleMs / 1000) { this.onsets.push({ t: p.t, s: p.peak / p.floor, dur: p.dur }); this.pending = null; }
    } else if (env.length >= 12) {
      const before = env.slice(-12, -2).slice().sort((a, b) => a - b);
      const floor = Math.max(before[Math.floor(before.length / 2)], 1e-5);
      const prev = Math.min(env[env.length - 1], env[env.length - 2]); // a tap can start part-way through a frame
      if (e >= this.k.minLevel && e >= floor * this.k.rise && e >= prev * this.k.jump) this.pending = { t: this.t, peak: e, floor, min: e };
    }
    env.push(e);
    if (env.length > 40) env.shift();
    while (this.onsets.length && this.t - this.onsets[0].t > 6) this.onsets.shift();
  }
  check() {
    const o = this.onsets;
    if (o.length < 2) return null;
    const last = o[o.length - 1];
    // fast: say it as soon as enough knocks in a row are heard, without waiting for the knocking to stop
    if (this.k.early && last.t > this.used && o.length >= this.k.early) {
      let j = o.length - 1;
      while (j > 0) { const g = o[j].t - o[j - 1].t; if (g < this.k.gapMin || g > this.k.earlyGap) break; j--; } // knocking is quicker than footsteps
      const b = o.slice(j), qb = j === 0 ? true : b[0].t - o[j - 1].t >= this.k.quietBefore;
      // a knock booms for 20 ms or more; a key click is over in about 10 ms
      const boomy = b.filter(x => (x.dur || 0) >= this.k.earlyBoom).length >= Math.ceil(b.length / 2);
      if (b.length >= this.k.early && qb && boomy && b[0].t > this.burstSaid) { this.used = last.t; this.burstSaid = b[0].t; return { knocks: b.length, strength: Math.min(...b.map(x => x.s)), early: true }; }
    }
    if (last.t <= this.used) return null; // already reported
    // walk back from the last tap while the gaps look like knocking
    let i = o.length - 1, widest = 0;
    while (i > 0) { const g = o[i].t - o[i - 1].t; if (g < this.k.gapMin || g > this.k.gapMax) break; widest = Math.max(widest, g); i--; }
    // the knocking has stopped once it has been quiet for longer than its gaps (footsteps 0.5 s apart keep going)
    if (this.t - last.t < Math.max(this.k.quietAfter, widest * 1.5)) return null;
    const burst = o.slice(i);
    this.used = last.t;
    if (burst[0].t <= this.burstSaid) return null; // already said early
    const quietBefore = i === 0 ? true : burst[0].t - o[i - 1].t >= this.k.quietBefore;
    if (burst.length < 2 || burst.length > 6 || !quietBefore) return null;
    return { knocks: burst.length, strength: Math.min(...burst.map(b => b.s)) };
  }
}
// What the sound AI says about a moment, for deciding if a tap pattern is knocking.
const KNOCKISH = ['knock', 'door', 'tap', 'wood', 'thump, thud', 'doorbell', 'ding-dong', 'slam'];
// How sure the sound AI is that music is playing, with or without singing. Before Dec 27 only the labels "Music",
// "Musical instrument", "Singing" and "Song" counted; instrumental music through a phone often scores low on "Music"
// and spreads over instruments and styles (guitar, piano, drums, electronic, jazz...), so songs without words were missed.
const MUSIC_NAME = /music|musical instrument|singing|song|choir|rapping|a capella|lullaby|jingle|guitar|piano|keyboard \(musical\)|synthesizer|sampler|organ|drum|cymbal|snare|hi-hat|percussion|tabla|marimba|xylophone|vibraphone|glockenspiel|steelpan|timpani|bass guitar|violin|fiddle|cello|double bass|string section|orchestra|bowed string|plucked string|strum|harp|ukulele|banjo|mandolin|sitar|zither|accordion|harmonica|bagpipes|didgeridoo|trumpet|trombone|french horn|brass instrument|saxophone|clarinet|flute|wind instrument|scratching \(performance\)|beatboxing|rock and roll|hip hop|jazz|blues|reggae|funk|disco|techno|dubstep|drum and bass|trance|swing|bluegrass|flamenco|salsa|ska|punk|grunge|heavy metal|soul|gospel|opera|ambient|new-age|chant|mantra/i;
const NOT_MUSIC = /bell|chime|tuning fork|change ringing|heart|computer keyboard|typing/i;
export function musicScore(categories) {
  let top = 0, rest = 0;
  for (const c of categories || []) {
    const n = String(c.categoryName);
    if (!MUSIC_NAME.test(n) || NOT_MUSIC.test(n)) continue;
    if (/^(music|musical instrument)$/i.test(n)) top = Math.max(top, c.score);
    else if (c.score >= 0.05) rest += c.score;
  }
  return Math.min(1, Math.max(top, top * 0.5 + rest));
}

export function knockScore(categories) {
  let k = 0;
  for (const c of categories || []) if (KNOCKISH.includes(String(c.categoryName).toLowerCase())) k = Math.max(k, c.score);
  return k;
}
// A burst of taps counts as knocking when the sound AI doesn't hear talking or music over it,
// and either it hears something like a knock or there were 3 or more clear taps.
export function isKnocking(burst, ai) {
  if (!burst) return false;
  const { knock = 0, speech = 0, music = 0 } = ai || {};
  // words and music have sharp starts too: over them, only count it if the sound AI hears a knock
  if (speech >= 0.3 || music >= 0.3) return knock >= 0.15;
  return knock >= 0.05 || burst.knocks >= 3;
}

// When the sound AI is sure it hears dishes or clinking glass, a beep pattern is probably that, not an alarm.
const CLINK_LABELS = ['dishes, pots, and pans', 'cutlery, silverware', 'chink, clink', 'glass', 'wind chime', 'bell', 'jingle bell', 'tuning fork', 'music', 'musical instrument', 'telephone bell ringing', 'ringtone', 'telephone'];
export function clinkNotAlarm(categories) {
  let clink = 0, alarm = 0;
  for (const c of categories || []) {
    const n = String(c.categoryName).toLowerCase();
    if (CLINK_LABELS.includes(n)) clink = Math.max(clink, c.score);
    if (SOUND_TYPES.alarm.labels.some(l => l.toLowerCase() === n)) alarm = Math.max(alarm, c.score);
  }
  return clink >= 0.3 && clink > alarm * 2;
}


// ---------- Learning from your fixes ----------
// When you fix a caption, Sightline lines up the old and new words and remembers what you changed
// ("fizz ed" -> "phys ed"). Next time it hears the same thing, it writes it your way. A change to an
// everyday word ("there" -> "their") is only used after you've made the same fix twice, because the
// everyday word is usually right.
const tokensOf = t => [...String(t).matchAll(/[A-Za-z0-9][A-Za-z0-9'’]*/g)].map(m => ({ w: m[0], k: m[0].toLowerCase().replace(/’/g, "'"), s: m.index, e: m.index + m[0].length }));
export function learnFixes(before, after) {
  const a = tokensOf(before), b = tokensOf(after);
  if (!a.length || !b.length || a.length > 120 || b.length > 120) return [];
  // longest common subsequence of words, then the runs between matches are the changes
  const L = Array.from({ length: a.length + 1 }, () => new Int16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i].k === b[j].k ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0, ri = 0, rj = 0;
  const flush = () => {
    const from = a.slice(ri, i);
    let to = b.slice(rj, j);
    // words added after the fix ("Wednesday, Mr. Okafor said") are new, not part of the fix
    if (to.length > from.length + 1) to = to.slice(0, from.length);
    if (from.length && to.length && from.length <= 3) {
      const f = from.map(t => t.k).join(' '), tt = after.slice(to[0].s, to[to.length - 1].e);
      if (f !== tt) out.push({ from: f, to: tt });
    }
  };
  while (i < a.length && j < b.length) {
    if (a[i].k === b[j].k) { flush(); i++; j++; ri = i; rj = j; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  i = a.length; j = b.length; flush();
  return out;
}
export function rememberFixes(list, pairs) {
  const out = (list || []).map(f => ({ ...f }));
  for (const p of pairs) {
    const had = out.find(f => f.from === p.from);
    if (had) { had.n = had.to === p.to ? had.n + 1 : 1; had.to = p.to; }
    else out.push({ from: p.from, to: p.to, n: 1 });
  }
  return out.slice(-300);
}
function fixReady(f) {
  const everyday = f.from.split(' ').every(w => COMMON_WORDS.has(w));
  return f.n >= (everyday ? 2 : 1);
}
export function applyFixes(text, fixes) {
  const ready = (fixes || []).filter(fixReady).sort((x, y) => y.from.split(' ').length - x.from.split(' ').length);
  if (!text || !ready.length) return text;
  const toks = tokensOf(text);
  let res = '', at = 0, i = 0;
  while (i < toks.length) {
    let hit = null;
    for (const f of ready) {
      const ws = f.from.split(' '), n = ws.length;
      if (i + n > toks.length) continue;
      let ok = true;
      for (let k = 0; k < n && ok; k++) {
        if (toks[i + k].k !== ws[k]) ok = false;
        else if (k && !/^[\s-]+$/.test(text.slice(toks[i + k - 1].e, toks[i + k].s))) ok = false;
      }
      if (ok) { hit = { f, n }; break; }
    }
    if (hit) {
      let to = hit.f.to;
      // keep a capital letter at the start of a sentence
      if (/^[A-Z]/.test(toks[i].w) && /^[a-z]/.test(to) && (i === 0 || /[.!?]\s*$/.test(text.slice(0, toks[i].s)))) to = to[0].toUpperCase() + to.slice(1);
      res += text.slice(at, toks[i].s) + to; at = toks[i + hit.n - 1].e; i += hit.n;
    } else i++;
  }
  return res + text.slice(at);
}
// Saved conversations: which ones mention these words, and the bit around the first match.
export function searchHistory(items, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return (items || []).map(h => ({ h, snippet: '' }));
  const out = [];
  for (const h of items || []) {
    const t = String(h.text || ''), at = t.toLowerCase().indexOf(q);
    if (at < 0) continue;
    const s = Math.max(0, t.lastIndexOf('\n', at) + 1, at - 60), e = Math.min(t.length, at + q.length + 80);
    out.push({ h, snippet: (s > 0 ? '…' : '') + t.slice(s, e).replace(/\n/g, ' ') + (e < t.length ? '…' : ''), at: at - s + (s > 0 ? 1 : 0), len: q.length });
  }
  return out;
}

// ---------- Sounds it heard: a list of the alerts from the last day, like a sound timeline ----------
// Only the kind of sound, the time and the direction are kept, never any sound itself.
export function logSound(list, entry, now = Date.now()) {
  const day = 24 * 3600e3;
  const out = (list || []).filter(e => now - e.at < day);
  const last = out[out.length - 1];
  // the same sound going on and on is one entry, with a count
  if (last && last.type === entry.type && entry.at - (last.until || last.at) < 90e3) { last.until = entry.at; last.n = (last.n || 1) + 1; }
  else out.push({ type: entry.type, at: entry.at, ...(entry.dir ? { dir: entry.dir } : {}) });
  return out.slice(-200);
}
