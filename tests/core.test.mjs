import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findName, parseNames, highlightParts, mergeSettings, SoundAlerter, Transcript, LoudDetector,
  speechErrorMessage, isUnsure, editDistance, SOUND_TYPES, DEFAULT_SETTINGS, DEMO_SCRIPT,
  Tagger, speechScore, UnclearWatch, TURN_GAP_MS, SHOW_CARDS, AMBIENT, VoiceFeel, wordTaps, VOICE_TAP_MS, lineToText, voicing, voiceBuzz,
  VoiceFeatures, trainVoiceModel, voiceProb, scoreVoiceModel, splitRecordings, SpeechGate, FEATURE_NAMES,
} from '../core.js';

test('name is found in plain speech', () => {
  assert.equal(findName('hey Lucas can you come here', ['Lucas']), 'Lucas');
  assert.equal(findName('LUCAS!', ['lucas']), 'lucas');
  assert.equal(findName("Is that Lucas's coat?", ['Lucas']), 'Lucas');
});

test('name tolerates one wrong letter on longer names only', () => {
  assert.equal(findName('is Lukas here', ['Lucas']), 'Lucas');        // 5 letters: 1 error ok
  assert.equal(findName('is Sammy here', ['Sam']), null);             // short name: exact only
  assert.equal(findName('Sam, your turn', ['Sam']), 'Sam');
  assert.equal(findName('lucky day', ['Lucas']), null);
});

test('name does not match inside other words', () => {
  assert.equal(findName('the sample is ready', ['Sam']), null);
  assert.equal(findName('Alexander called', ['Alex']), null);
});

test('multi-word names and accents', () => {
  assert.equal(findName('is Mary Ann ready', ['Mary Ann']), 'Mary Ann');
  assert.equal(findName('José, come here', ['Jose']), 'Jose');
  assert.equal(findName('nothing here', []), null);
  assert.equal(findName('', ['Sam']), null);
});

test('parseNames trims, splits and limits', () => {
  assert.deepEqual(parseNames(' Sam , Sammy,, \nSamuel '), ['Sam', 'Sammy', 'Samuel']);
  assert.equal(parseNames('a,b,c,d,e,f,g,h,i,j').length, 8);
  assert.deepEqual(parseNames(''), []);
});

test('highlightParts keeps the text identical and marks names', () => {
  const parts = highlightParts('Hi Sam, ready?', ['Sam']);
  assert.equal(parts.map(p => p.text).join(''), 'Hi Sam, ready?');
  assert.deepEqual(parts.filter(p => p.name).map(p => p.text), ['Sam,']);
});

test('settings merge fills defaults and rejects bad values', () => {
  const s = mergeSettings({ textSize: 999, theme: 'neon', names: ['Sam', '', 5], alertTypes: { dog: false } });
  assert.equal(s.textSize, 72);
  assert.equal(s.theme, 'dark');
  assert.deepEqual(s.names, ['Sam']);
  assert.equal(s.alertTypes.dog, false);
  assert.equal(s.alertTypes.alarm, true);
  assert.equal(mergeSettings(null).saveHistory, false, 'history must be off by default');
  assert.equal(mergeSettings('garbage').textSize, DEFAULT_SETTINGS.textSize);
});

test('every sound type has a vibration level and every default toggle exists', () => {
  for (const [k, def] of Object.entries(SOUND_TYPES)) {
    assert.ok(['urgent', 'attention', 'info'].includes(def.level), k);
    assert.ok(k in DEFAULT_SETTINGS.alertTypes, `default toggle for ${k}`);
  }
});

test('sound alert needs 2 of 3 frames, then respects cooldown', () => {
  let t = 0;
  const a = new SoundAlerter({ now: () => t });
  const on = DEFAULT_SETTINGS.alertTypes;
  const bell = [{ categoryName: 'Doorbell', score: 0.8 }];
  assert.deepEqual(a.push(bell, on), []);                    // first frame: wait
  t = 500;
  assert.equal(a.push(bell, on)[0].type, 'doorbell');         // second frame: alert
  t = 1000;
  assert.deepEqual(a.push(bell, on), []);                    // cooldown
  t = 9500;
  assert.equal(a.push(bell, on)[0].type, 'doorbell');         // after 8 s: again
});

test('one odd frame does not alert, low scores do not alert', () => {
  const a = new SoundAlerter({ now: () => 0 });
  const on = DEFAULT_SETTINGS.alertTypes;
  a.push([{ categoryName: 'Siren', score: 0.9 }], on);
  a.push([{ categoryName: 'Music', score: 0.9 }], on);
  assert.deepEqual(a.push([{ categoryName: 'Music', score: 0.9 }], on), []);
  const b = new SoundAlerter({ now: () => 0 });
  b.push([{ categoryName: 'Dog', score: 0.3 }], on);
  assert.deepEqual(b.push([{ categoryName: 'Dog', score: 0.3 }], on), []);   // info needs 0.45
});

test('turned-off sounds never alert, urgent sorts first', () => {
  const a = new SoundAlerter({ now: () => 0 });
  const on = { ...DEFAULT_SETTINGS.alertTypes, dog: false };
  const frame = [{ categoryName: 'Dog', score: 0.9 }, { categoryName: 'Smoke detector, smoke alarm', score: 0.5 },
    { categoryName: 'Doorbell', score: 0.9 }];
  a.push(frame, on);
  assert.deepEqual(a.push(frame, on).map(f => f.type), ['alarm', 'doorbell']);
});

test('transcript capitalizes, ignores blanks and merges Android repeats', () => {
  let t = 0;
  const tr = new Transcript(300, () => t);
  assert.equal(tr.addFinal('   '), null);
  assert.equal(tr.addFinal('hello there').line.text, 'Hello there');
  t = 1000;
  const r = tr.addFinal('hello there how are you');
  assert.equal(r.replaced, true);
  assert.equal(tr.lines.length, 1);
  assert.equal(tr.lines[0].text, 'Hello there how are you');
  t = 9000;
  assert.equal(tr.addFinal('hello there how are you').replaced, false, 'same words much later are a new line');
  assert.equal(tr.lines.length, 2);
  tr.addYou('I am fine');
  assert.match(tr.toText(), /You: I am fine/);
});

test('transcript keeps a bounded number of lines', () => {
  let t = 0;
  const tr = new Transcript(3, () => (t += 10000));
  for (const w of ['one', 'two', 'three', 'four']) tr.addFinal(w);
  assert.deepEqual(tr.lines.map(l => l.text), ['Two', 'Three', 'Four']);
});

test('loud detector fires once per burst', () => {
  const d = new LoudDetector();
  for (let i = 0; i < 50; i++) d.push(0.01);
  assert.equal(d.push(0.5), false);
  assert.equal(d.push(0.5), true);
  assert.equal(d.push(0.5), false);
  d.push(0.01);
  d.push(0.5);
  assert.equal(d.push(0.5), true);
});

test('speech errors map to plain, actionable messages', () => {
  assert.equal(speechErrorMessage('no-speech'), null);
  assert.equal(speechErrorMessage('aborted'), null);
  assert.equal(speechErrorMessage('not-allowed').fatal, true);
  assert.match(speechErrorMessage('not-allowed').text, /microphone is blocked/);
  assert.equal(speechErrorMessage('network').fatal, false);
  assert.equal(speechErrorMessage('something-new').fatal, false);
});

test('unsure only for real low confidence (0 means unknown)', () => {
  assert.equal(isUnsure(0), false);
  assert.equal(isUnsure(0.5), true);
  assert.equal(isUnsure(0.9), false);
  assert.equal(isUnsure(undefined), false);
});

test('edit distance basics', () => {
  assert.equal(editDistance('lucas', 'lukas'), 1);
  assert.equal(editDistance('', 'abc'), 3);
  assert.equal(editDistance('same', 'same'), 0);
});

test('demo script is in time order and ends', () => {
  for (let i = 1; i < DEMO_SCRIPT.length; i++) assert.ok(DEMO_SCRIPT[i].at > DEMO_SCRIPT[i - 1].at);
  assert.ok(DEMO_SCRIPT.at(-1).end);
  for (const s of DEMO_SCRIPT) if (s.sound) assert.ok(SOUND_TYPES[s.sound], s.sound);
});

test('every sound type has its own vibration and an icon', () => {
  const seen = new Set();
  for (const [k, def] of Object.entries(SOUND_TYPES)) {
    assert.ok(Array.isArray(def.vibrate) && def.vibrate.length, k);
    assert.ok(def.icon.startsWith('i-'), k);
    const key = def.vibrate.join(',');
    assert.ok(!seen.has(key), `${k} buzz must differ from the others`);
    seen.add(key);
  }
});

test('tagger writes laughter after 2 of 3 frames, then waits', () => {
  let t = 0;
  const g = new Tagger({ now: () => t });
  const laugh = [{ categoryName: 'Laughter', score: 0.7 }];
  assert.deepEqual(g.push(laugh), []);
  t = 500;
  assert.deepEqual(g.push(laugh), ['laughter']);
  t = 1000;
  assert.deepEqual(g.push(laugh), [], 'cooldown');
  t = 14000;
  assert.deepEqual(g.push(laugh), ['laughter']);
  assert.deepEqual(new Tagger().push([{ categoryName: 'Laughter', score: 0.1 }]), []);
  for (const def of Object.values(AMBIENT)) assert.ok(def.tag && def.labels.length);
});

test('speech score and the unclear-speech hint', () => {
  assert.equal(speechScore([{ categoryName: 'Speech', score: 0.8 }, { categoryName: 'Dog', score: 0.9 }]), 0.8);
  assert.equal(speechScore([]), 0);
  let t = 0;
  const u = new UnclearWatch({ now: () => t });
  t = 1000;
  for (let i = 0; i < 4; i++) assert.equal(u.push(0.9), false, 'not before 4 s without words');
  t = 5000;
  assert.equal(u.push(0.9), true);
  assert.equal(u.push(0.9), false, 'once, then a long pause');
  u.words();
  t = 40000;
  assert.equal(u.push(0.9), false, 'needs 4 talking frames in a row again');
});

test('a long pause starts a new turn; tags and your replies are kept', () => {
  let t = 0;
  const tr = new Transcript(300, () => t);
  assert.equal(tr.addFinal('first').line.newTurn, false);
  t = 1000;
  assert.equal(tr.addFinal('second thing').line.newTurn, false);
  t = 1000 + TURN_GAP_MS + 500;
  assert.equal(tr.addFinal('someone else').line.newTurn, true);
  tr.addTag('laughter');
  tr.addYou('ok');
  assert.match(tr.toText(), /\[laughter\]/);
  assert.match(tr.toText(), /You: ok/);
});

// one "syllable": a burst of loudness then a dip, in ~45 ms audio blocks
function say(v, level, blocks = 3) {
  const taps = [];
  for (let i = 0; i < blocks; i++) { const r = v.push(level); if (r) taps.push(r); v.t += 45; }
  for (let i = 0; i < 3; i++) { v.push(0.004); v.t += 45; }
  return taps;
}
function voiceAt() {
  const v = new VoiceFeel({ now: () => v.t });
  v.t = 0;
  for (let i = 0; i < 40; i++) { v.push(0.004); v.t += 45; } // quiet room first
  return v;
}

test('voice feel taps once per syllable, not every audio block', () => {
  const v = voiceAt();
  const taps = [...say(v, 0.05), ...say(v, 0.05), ...say(v, 0.05)];
  assert.equal(taps.length, 3);
  assert.ok(taps.every(t => t.ms === VOICE_TAP_MS.normal));
});

test('voice feel: loud words tap strong, quiet ones soft, then the line is marked', () => {
  const v = voiceAt();
  for (let i = 0; i < 6; i++) say(v, 0.05);   // learn normal speech
  v.takeTone();
  const loud = [...say(v, 0.2), ...say(v, 0.2), ...say(v, 0.2)];
  assert.ok(loud.every(t => t.level === 'loud'), JSON.stringify(loud));
  assert.equal(v.takeTone(), 'loud');
  const v2 = voiceAt();
  for (let i = 0; i < 6; i++) say(v2, 0.06);
  v2.takeTone();
  const quiet = [...say(v2, 0.02), ...say(v2, 0.02), ...say(v2, 0.02)];
  assert.ok(quiet.every(t => t.level === 'quiet'), JSON.stringify(quiet));
  assert.equal(v2.takeTone(), 'quiet');
  assert.equal(v2.takeTone(), '', 'nothing said since');
});

test('voice feel stays still when it is not a voice, and in a quiet room', () => {
  const v = voiceAt();
  let n = 0;
  for (let i = 0; i < 5; i++) { if (v.push(0.2, false)) n++; v.t += 45; v.push(0.004, false); v.t += 45; }
  for (let i = 0; i < 50; i++) { if (v.push(0.005)) n++; v.t += 45; }
  assert.equal(n, 0);
});

test('word taps: one per word, longer gap after punctuation, tone changes strength', () => {
  assert.deepEqual(wordTaps('Hi, there you'), [28, 380, 28, 170, 28]);
  assert.equal(wordTaps('hey', 'loud')[0], VOICE_TAP_MS.loud);
  assert.deepEqual(wordTaps(''), []);
  assert.match(lineToText({ text: 'Stop', at: 0, tone: 'loud' }), /Stop \(loudly\)/);
});

function block(fn, rate = 48000, n = 2048) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = fn(i / rate);
  return a;
}
// a voice-like sound: 140 Hz with overtones
const vowel = t => 0.3 * Math.sin(2 * Math.PI * 140 * t) + 0.15 * Math.sin(2 * Math.PI * 280 * t) + 0.1 * Math.sin(2 * Math.PI * 420 * t);
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.4; };

test('voicing: a humming voice is voiced and its pitch is found', () => {
  const v = voicing(block(vowel), 48000);
  assert.equal(v.voiced, true, JSON.stringify(v));
  assert.ok(Math.abs(v.pitch - 140) <= 6, JSON.stringify(v));
  const v44 = voicing(block(vowel, 44100), 44100);
  assert.equal(v44.voiced, true, '44.1 kHz phones too');
});

test('voicing: hiss (s, f, sh) and silence are not voiced', () => {
  assert.equal(voicing(block(() => noise()), 48000).voiced, false);
  assert.equal(voicing(new Float32Array(2048), 48000).voiced, false);
  assert.equal(voicing(new Float32Array(10), 48000).voiced, false);
});

test('voice buzz: loud is one steady buzz, quiet is pulsed and lighter than normal', () => {
  assert.deepEqual(voiceBuzz(2.5, 43), [58]);
  const on = p => p.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  const normal = voiceBuzz(1, 43), quiet = voiceBuzz(0.3, 43);
  assert.ok(on(quiet) < on(normal), `${on(quiet)} < ${on(normal)}`);
  assert.equal(normal.length % 2, 1, 'pattern ends on a buzz, not a gap');
});

// ----- made-up audio for the training tests (48 kHz, 2048-sample blocks like the app) -----
function rng(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function makeAudio(kind, seconds, seedNum) {
  const R = rng(seedNum), rate = 48000, n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let x = (R() - 0.5) * 0.004; // room
    if (kind === 'talk') {
      // syllables: ~170 ms voiced, ~90 ms gap, pitch wandering 110-220 Hz, loudness varying
      const syl = Math.floor(t / 0.26), inSyl = (t % 0.26) < 0.17;
      const f0 = 150 + 50 * Math.sin(syl * 1.7) + 20 * Math.sin(t * 9);
      phase += 2 * Math.PI * f0 / rate;
      if (inSyl) {
        const env = Math.sin(Math.PI * (t % 0.26) / 0.17) * (0.5 + 0.5 * Math.abs(Math.sin(syl * 2.3)));
        x += env * (0.12 * Math.sin(phase) + 0.06 * Math.sin(2 * phase) + 0.03 * Math.sin(3 * phase));
      } else if ((t % 0.26) < 0.2 && syl % 3 === 0) x += (R() - 0.5) * 0.05; // an "s" now and then
    } else if (kind === 'hum') { // fan motor, fridge, a held music note
      phase += 2 * Math.PI * 220 / rate;
      x += 0.1 * Math.sin(phase) + 0.05 * Math.sin(2 * phase);
    } else if (kind === 'noise') { // traffic, running water
      x += (R() - 0.5) * 0.15;
    } else if (kind === 'clinks') { // dishes: short sharp hits
      if ((t % 0.7) < 0.02) x += (R() - 0.5) * 0.6;
    }
    out[i] = x;
  }
  return out;
}
function featureRows(kind, seconds, seedNum) {
  const a = makeAudio(kind, seconds, seedNum), vf = new VoiceFeatures(), rows = [];
  for (let i = 0; i + 2048 <= a.length; i += 2048) rows.push(vf.push(a.subarray(i, i + 2048), 48000));
  return rows.slice(12);
}

test('voice features: one number per feature, and talk has a syllable beat that a steady hum lacks', () => {
  const talk = featureRows('talk', 3, 3), hum = featureRows('hum', 3, 4);
  assert.equal(talk[0].length, FEATURE_NAMES.length);
  const avg = (rows, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length;
  assert.ok(avg(talk, 6) > avg(hum, 6) * 3, `beat talk ${avg(talk, 6)} vs hum ${avg(hum, 6)}`);
});

test('training learns talk from hum, noise and clinks, on recordings it never saw', () => {
  const recs = [];
  let seedN = 11;
  for (let k = 0; k < 5; k++) {
    recs.push({ talk: true, rows: featureRows('talk', 4, seedN++) });
    for (const kind of ['hum', 'noise', 'clinks']) recs.push({ talk: false, rows: featureRows(kind, 4, seedN++) });
  }
  const split = splitRecordings(recs);
  assert.equal(split.heldOut, true);
  const rows = list => { const X = [], y = []; for (const r of list) for (const x of r.rows) { X.push(x); y.push(r.talk ? 1 : 0); } return { X, y }; };
  const tr = rows(split.train), te = rows(split.test);
  const model = trainVoiceModel(tr.X, tr.y);
  const s = scoreVoiceModel(model, te.X, te.y);
  assert.ok(s.accuracy >= 0.85, JSON.stringify(s));
  assert.ok(s.falseBuzz <= 0.1, 'rarely buzzes for noise: ' + JSON.stringify(s));
  const p = voiceProb(model, te.X[0]);
  assert.ok(p >= 0 && p <= 1);
  assert.equal(model.w.length, FEATURE_NAMES.length);
  assert.ok(JSON.stringify(model).length < 2000, 'small enough to store and share');
});

test('split keeps every 5th recording for testing, or reuses all when there are too few', () => {
  const few = [{ talk: true }, { talk: false }];
  assert.equal(splitRecordings(few).heldOut, false);
  const many = Array.from({ length: 10 }, (_, i) => ({ talk: i % 2 === 0 }));
  const s = splitRecordings(many);
  assert.equal(s.test.length, 2);
  assert.equal(s.train.length, 8);
});

test('speech gate: needs a few blocks to start, rides over short gaps, then stops', () => {
  const g = new SpeechGate({ attack: 2, hold: 3 });
  assert.equal(g.push(true), false, 'one block is not enough (a single clink)');
  assert.equal(g.push(true), true);
  assert.equal(g.push(false), true, 'gap between words');
  assert.equal(g.push(false), true);
  assert.equal(g.push(false), true);
  assert.equal(g.push(false), false, 'longer silence stops it');
});

test('show cards exist and are short', () => {
  assert.ok(SHOW_CARDS.length >= 4);
  for (const c of SHOW_CARDS) assert.ok(c.label && c.text.length < 140);
});
