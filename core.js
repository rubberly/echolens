// EchoLens core logic: no DOM, no browser APIs, so it can be unit-tested in Node.

export const DEFAULT_SETTINGS = {
  names: [],               // words that trigger a "someone said your name" alert
  textSize: 30,            // caption font size in px
  theme: 'dark',           // dark | light | contrast
  language: 'en-US',
  captions: true,
  soundAlerts: true,
  vibrate: true,
  flash: true,
  keepAwake: true,
  saveHistory: false,      // off by default: nothing is kept unless the user asks
  showUnsure: true,        // underline lines the recognizer was unsure about
  speakVoice: '',
  alertTypes: {
    alarm: true, siren: true, glass: true, doorbell: true, baby: true,
    name: true, phone: true, dog: true, water: false, speech: false, loud: true,
  },
  onboarded: false,
};

// Sound categories. labels are YAMNet / AudioSet class names.
export const SOUND_TYPES = {
  alarm:    { title: 'Alarm', detail: 'Smoke, fire or alarm clock', icon: '🚨', level: 'urgent',
              labels: ['Smoke detector, smoke alarm', 'Fire alarm', 'Alarm', 'Alarm clock', 'Buzzer'] },
  siren:    { title: 'Siren or horn', detail: 'Emergency vehicle or car horn', icon: '🚑', level: 'urgent',
              labels: ['Siren', 'Civil defense siren', 'Police car (siren)', 'Ambulance (siren)',
                       'Fire engine, fire truck (siren)', 'Emergency vehicle', 'Vehicle horn, car horn, honking',
                       'Air horn, truck horn'] },
  glass:    { title: 'Glass breaking', detail: 'Something shattered', icon: '💥', level: 'urgent',
              labels: ['Shatter', 'Glass', 'Breaking'] },
  doorbell: { title: 'Door', detail: 'Doorbell or knocking', icon: '🚪', level: 'attention',
              labels: ['Doorbell', 'Ding-dong', 'Knock'] },
  baby:     { title: 'Baby crying', detail: 'A baby or child is crying', icon: '👶', level: 'attention',
              labels: ['Baby cry, infant cry', 'Crying, sobbing'] },
  name:     { title: 'Someone said your name', detail: 'Heard in the captions', icon: '👋', level: 'attention',
              labels: [] },
  phone:    { title: 'Phone ringing', detail: 'A phone or ringtone', icon: '📞', level: 'attention',
              labels: ['Telephone bell ringing', 'Ringtone', 'Telephone'] },
  dog:      { title: 'Dog barking', detail: 'A dog nearby', icon: '🐕', level: 'info',
              labels: ['Dog', 'Bark', 'Howl', 'Bow-wow'] },
  water:    { title: 'Water running', detail: 'A tap or sink is running', icon: '🚰', level: 'info',
              labels: ['Water tap, faucet', 'Sink (filling or washing)'] },
  loud:     { title: 'Loud sound', detail: 'A sudden loud noise nearby', icon: '🔊', level: 'attention',
              labels: [] },
  speech:   { title: 'Someone is talking', detail: 'Speech nearby (when captions are off)', icon: '💬', level: 'info',
              labels: ['Speech', 'Conversation', 'Narration, monologue'] },
};

export const LEVELS = {
  urgent:    { vibrate: [600, 200, 600, 200, 600], minScore: 0.25, cooldownMs: 6000 },
  attention: { vibrate: [250, 150, 250],           minScore: 0.35, cooldownMs: 8000 },
  info:      { vibrate: [180],                     minScore: 0.45, cooldownMs: 15000 },
};

const LABEL_TO_TYPE = new Map();
for (const [type, def] of Object.entries(SOUND_TYPES)) {
  for (const l of def.labels) LABEL_TO_TYPE.set(l.toLowerCase(), type);
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

export function mergeSettings(saved) {
  const src = saved && typeof saved === 'object' ? saved : {};
  const s = { ...DEFAULT_SETTINGS, ...src };
  s.alertTypes = { ...DEFAULT_SETTINGS.alertTypes, ...(src.alertTypes && typeof src.alertTypes === 'object' ? src.alertTypes : {}) };
  s.names = Array.isArray(s.names) ? s.names.filter(n => typeof n === 'string' && n.trim()).map(n => n.trim()) : [];
  s.textSize = clamp(Number(s.textSize) || DEFAULT_SETTINGS.textSize, 18, 72);
  if (!['dark', 'light', 'contrast'].includes(s.theme)) s.theme = 'dark';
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
export class SoundAlerter {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.history = [];
    this.lastFired = {};
  }

  // categories: [{ categoryName, score }], enabled: { alarm: true, ... }
  push(categories, enabled) {
    const frame = {};
    for (const c of categories || []) {
      const type = LABEL_TO_TYPE.get(String(c.categoryName).toLowerCase());
      if (!type || !enabled || !enabled[type]) continue;
      const lvl = LEVELS[SOUND_TYPES[type].level];
      if (c.score >= lvl.minScore) frame[type] = Math.max(frame[type] || 0, c.score);
    }
    this.history.push(frame);
    if (this.history.length > 3) this.history.shift();

    const fired = [];
    for (const type of Object.keys(frame)) {
      const hits = this.history.filter(f => f[type]).length;
      if (hits < 2) continue;
      if (this.fire(type)) fired.push({ type, score: frame[type] });
    }
    const order = { urgent: 0, attention: 1, info: 2 };
    fired.sort((a, b) => order[SOUND_TYPES[a.type].level] - order[SOUND_TYPES[b.type].level] || b.score - a.score);
    return fired;
  }

  // True if an alert of this type may fire now (its cooldown has passed); records the time.
  fire(type) {
    const t = this.now();
    const cd = LEVELS[SOUND_TYPES[type].level].cooldownMs;
    if (this.lastFired[type] !== undefined && t - this.lastFired[type] < cd) return false;
    this.lastFired[type] = t;
    return true;
  }

  reset() { this.history = []; }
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

// Keeps the finished caption lines plus the line still being heard.
export class Transcript {
  constructor(max = 300, now = () => Date.now()) { this.lines = []; this.interim = ''; this.max = max; this.now = now; }
  // Returns { line, replaced }. Android Chrome sometimes sends the same sentence again,
  // growing, as a new final result: that updates the last line instead of repeating it.
  addFinal(text, confidence = 1) {
    const t = String(text).trim();
    this.interim = '';
    if (!t) return null;
    const last = this.lines[this.lines.length - 1];
    if (last && !last.you && this.now() - last.at < 4000) {
      const a = normalizeLine(last.text), b = normalizeLine(t);
      if (a === b || (b.startsWith(a) && a.length >= 4)) {
        last.text = capitalize(t);
        last.confidence = confidence;
        last.at = this.now();
        return { line: last, replaced: true };
      }
    }
    const line = { text: capitalize(t), confidence, at: this.now() };
    this.lines.push(line);
    if (this.lines.length > this.max) this.lines.shift();
    return { line, replaced: false };
  }
  addYou(text) {
    const line = { text: String(text).trim(), confidence: 1, at: this.now(), you: true };
    if (!line.text) return null;
    this.lines.push(line);
    if (this.lines.length > this.max) this.lines.shift();
    return line;
  }
  setInterim(text) { this.interim = String(text || '').trim(); }
  clear() { this.lines = []; this.interim = ''; }
  toText() {
    return this.lines.map(l => `[${timeLabel(l.at)}] ${l.you ? 'You: ' : ''}${l.text}`).join('\n');
  }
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
      return { fatal: true, text: 'EchoLens isn\'t allowed to use the microphone. Allow the microphone for this site (the icon next to the web address), then tap Start.' };
    case 'audio-capture':
      return { fatal: true, text: 'The microphone is busy or missing. Close other apps that use it, then tap Start.' };
    case 'network':
      return { fatal: false, text: 'Captions need an internet connection in this browser. Trying again…' };
    case 'language-not-supported':
      return { fatal: true, text: 'This language isn\'t available here. Pick another language in Settings.' };
    case 'no-speech':
    case 'aborted':
      return null; // normal: a quiet room, or we stopped it ourselves
    default:
      return { fatal: false, text: 'Captions paused for a moment. Trying again…' };
  }
}

export const QUICK_PHRASES = [
  'Could you say that again?',
  'Please speak a little slower.',
  'Please face me when you talk.',
  'I\'m deaf. I read what you say on this screen.',
  'Thank you!',
];

export const DEFAULT_SHOW_CARD = 'I\'m deaf or hard of hearing.\nThis phone shows me your words.\nPlease face me and speak normally.';

// Scripted conversation for "Try the demo": no microphone needed.
export const DEMO_SCRIPT = [
  { at: 700,   interim: 'Hi there' },
  { at: 1700,  final: 'Hi there, thanks for coming in today.', confidence: 0.94 },
  { at: 2900,  interim: 'Can I get you' },
  { at: 4000,  final: 'Can I get you something to drink while you wait?', confidence: 0.9 },
  { at: 5600,  sound: 'doorbell' },
  { at: 7000,  final: 'Oh, that\'s the door. One second.', confidence: 0.88 },
  { at: 9200,  interim: '{name} are you' },
  { at: 10200, final: '{name}, are you ready? The doctor can see you now.', confidence: 0.83 },
  { at: 12800, sound: 'alarm' },
  { at: 14400, final: 'Sorry, that alarm is only a test. No need to leave.', confidence: 0.55 },
  { at: 16500, end: true },
];
