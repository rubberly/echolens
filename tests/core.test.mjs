import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findName, parseNames, highlightParts, mergeSettings, SoundAlerter, Transcript, LoudDetector,
  speechErrorMessage, isUnsure, editDistance, SOUND_TYPES, DEFAULT_SETTINGS, DEMO_SCRIPT,
  Tagger, speechScore, UnclearWatch, TURN_GAP_MS, SHOW_CARDS, AMBIENT, VoiceFeel, wordTaps, VOICE_TAP_MS, lineToText, voicing, voiceBuzz,
  sparseScores, denseScores, recordingClass, trainSoundTypes, soundTypeProbs, talkingProb, scoreSoundTypes,
  splitRecordings, SpeechGate, TALKING, YAMNET_CLASSES, LAB_TYPES, roleOf, roleWords, keepSoundFrames, TrainedEvents, isIgnoredNoise, VoicePrint, SpeakerTracker, AwayLog, awayItems, helpMessageLink, soundDirection, directionWords, DirectionTrack, nightStage, NIGHT_SOUNDS, MOUTH_SHAPES, mouthFeatures, mouthScore, HoldTimer, loudnessZone, pitchShape, wordCheck,
  FIELD_SENTENCES, SpeechSegmenter, resampleTo16k, cleanAsrText, asrModelFor, recap, recapText,
  makeRoomCode, parseRoomCode, sameSpeech, roomLineAction, summarizeField, fieldCSV,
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
  assert.equal(speechErrorMessage('phrases-not-supported'), null, 'name hints refused: start again quietly');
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

// ----- made-up sound-model scores for the training tests -----
// Each type lights up its own AudioSet scores (as YAMNet does), with overlap where real sounds overlap:
// TV has speech in it too, the kitchen has some clinks that look like "glass".
function rng(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const PROFILES = {
  Talking: { 0: 0.75, 1: 0.35, 2: 0.2 },                 // Speech, Conversation, Narration
  'TV or music': { 132: 0.6, 0: 0.3, 137: 0.25 },        // Music, some speech, Television
  'Kitchen and dishes': { 433: 0.4, 435: 0.35, 441: 0.2 },
  'Fan or air conditioning': { 341: 0.45, 506: 0.3 },
};
function frames(type, count, seed) {
  const R = rng(seed), out = [];
  for (let f = 0; f < count; f++) {
    const cats = [];
    for (const [i, s] of Object.entries(PROFILES[type])) cats.push({ index: Number(i), score: Math.max(0, Math.min(1, s + (R() - 0.5) * 0.4)) });
    for (let k = 0; k < 6; k++) cats.push({ index: Math.floor(R() * 521), score: R() * 0.15 }); // background clutter
    out.push(sparseScores(cats));
  }
  return out;
}
function recordingsOf(perType, seed) {
  const recs = [];
  for (const type of Object.keys(PROFILES)) {
    for (let k = 0; k < perType; k++) {
      recs.push({ talk: type === TALKING, kind: type === TALKING ? 'One person, close' : type, frames: frames(type, 15, seed++) });
    }
  }
  return recs;
}
const examples = list => {
  const X = [], labels = [];
  for (const r of list) for (const f of r.frames) { X.push(denseScores(f)); labels.push(recordingClass(r)); }
  return { X, labels };
};

test('sound-model scores are stored small and come back the same', () => {
  const s = sparseScores([{ index: 3, score: 0.5 }, { index: 1, score: 0.001 }, { index: 520, score: 0.12345 }]);
  assert.deepEqual(s, [[3, 0.5], [520, 0.123]]);
  const d = denseScores(s);
  assert.equal(d.length, YAMNET_CLASSES);
  assert.ok(Math.abs(d[520] - 0.123) < 1e-6);
  assert.equal(d[1], 0);
});

test('every kind of talking is one type; other sounds are their own types', () => {
  assert.equal(recordingClass({ talk: true, kind: 'Across a table' }), TALKING);
  assert.equal(recordingClass({ talk: false, kind: 'TV or music' }), 'TV or music');
});

test('training sorts talking, TV, dishes and fan apart, on recordings it never saw', () => {
  const recs = recordingsOf(8, 50);
  const split = splitRecordings(recs);
  assert.equal(split.heldOut, true);
  const tr = examples(split.train), te = examples(split.test);
  const model = trainSoundTypes(tr.X, tr.labels);
  assert.equal(model.classes[0], TALKING, 'Talking listed first');
  assert.equal(model.classes.length, 4);
  const s = scoreSoundTypes(model, te.X, te.labels);
  assert.ok(s.accuracy >= 0.9, JSON.stringify({ acc: s.accuracy, mix: s.mixups }));
  assert.ok(s.falseBuzz <= 0.08, 'TV with speech in it mostly does not buzz: ' + s.falseBuzz);
  assert.ok(s.missed <= 0.1, 'talking is caught: ' + s.missed);
  for (const c of s.perClass) assert.ok(c.right >= 0.8, `${c.name} ${c.right}`);
  const p = soundTypeProbs(model, te.X[0]);
  assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'chances add up to 100%');
  assert.ok(talkingProb(model, denseScores(frames(TALKING, 1, 999)[0])) > 0.5);
  assert.ok(talkingProb(model, denseScores(frames('Fan or air conditioning', 1, 998)[0])) < 0.5);
  assert.ok(JSON.stringify(model).length < 60000, 'small enough to store on the phone');
});

test('the results name what it mixes up', () => {
  const model = trainSoundTypes(...Object.values(examples(recordingsOf(3, 7))), { epochs: 5 });
  const s = scoreSoundTypes(model, ...Object.values(examples(recordingsOf(1, 900))));
  for (const m of s.mixups) assert.ok(m.was !== m.heardAs && m.times > 0);
  assert.equal(s.confusion.length, model.classes.length);
});

test('split holds back every 4th recording of each type, or uses all when there are too few', () => {
  assert.equal(splitRecordings([{ talk: true, kind: 'a' }, { talk: false, kind: 'Fan' }]).heldOut, false);
  const s = splitRecordings(recordingsOf(4, 1));
  assert.equal(s.heldOut, true);
  assert.equal(s.test.length, 4);
  assert.equal(s.train.length, 12);
});

test('speech gate: starts on talking, rides over short pauses, then stops', () => {
  const g = new SpeechGate({ attack: 2, hold: 2 });
  assert.equal(g.push(true), false, 'one half-second is not enough');
  assert.equal(g.push(true), true);
  assert.equal(g.push(false), true, 'pause between words');
  assert.equal(g.push(false), true);
  assert.equal(g.push(false), false, 'longer silence stops it');
});

test('show cards exist and are short', () => {
  assert.ok(SHOW_CARDS.length >= 4);
  for (const c of SHOW_CARDS) assert.ok(c.label && c.text.length < 140);
});

// ----- training every part: alerts, caption tags, everyday noise -----
test('every lab type has a job, and alert types point at real alerts', () => {
  for (const t of LAB_TYPES) {
    const r = roleOf(t.name);
    assert.ok(['talk', 'alert', 'tag', 'ignore'].includes(r.role), t.name);
    if (r.role === 'alert') assert.ok(SOUND_TYPES[r.alert], t.name);
    if (r.role === 'tag') assert.ok(Object.values(AMBIENT).some(a => a.tag === r.tag), t.name);
  }
  assert.equal(roleWords('Doorbell or knock'), 'someone at the door alert');
  assert.equal(roleWords('Laughter'), '[laughter] in captions');
  assert.equal(roleWords('Fan or air conditioning'), 'left alone');
  assert.equal(roleWords(TALKING), 'lip-reading buzz');
});

test('a short sound keeps only the moments it was there', () => {
  const fr = [...Array(16)].map((_, i) => [[i, 0.5]]);
  const levels = fr.map((_, i) => (i === 6 || i === 7 || i === 8 ? 0.2 : 0.01));
  const kept = keepSoundFrames(fr, levels);
  assert.deepEqual(kept.map(f => f[0][0]), [6, 7, 8]);
});

test('a trained doorbell raises the doorbell alert after 2 of 3 half-seconds; tags wait before repeating', () => {
  let t = 0;
  const ev = new TrainedEvents({ now: () => t });
  const classes = ['Talking', 'Doorbell or knock', 'Laughter', 'Fan or air conditioning'];
  const model = { classes, roles: Object.fromEntries(classes.map(c => [c, roleOf(c)])) };
  assert.deepEqual(ev.push(model, [0.1, 0.8, 0.05, 0.05]).alerts, []);
  assert.deepEqual(ev.push(model, [0.1, 0.8, 0.05, 0.05]).alerts, ['doorbell']);
  ev.reset();
  ev.push(model, [0.1, 0.1, 0.7, 0.1]);
  assert.deepEqual(ev.push(model, [0.1, 0.1, 0.7, 0.1]).tags, ['laughter']);
  t = 5000;
  assert.deepEqual(ev.push(model, [0.1, 0.1, 0.7, 0.1]).tags, []);
  t = 13000;
  assert.deepEqual(ev.push(model, [0.1, 0.1, 0.7, 0.1]).tags, ['laughter']);
  assert.equal(isIgnoredNoise(model, [0.1, 0.05, 0.05, 0.8]), true);
  assert.equal(isIgnoredNoise(model, [0.8, 0.05, 0.05, 0.1]), false);
});

test('training gives every type its role, so the app knows what each does', () => {
  const { X, labels } = examples(recordingsOf(4, 11));
  const m = trainSoundTypes(X, labels, { epochs: 60 });
  assert.equal(m.version, 3);
  assert.equal(m.roles[TALKING].role, 'talk');
  assert.equal(m.roles['Kitchen and dishes'].role, 'ignore');
});

test('the product site file still works if training was pasted under the old text', async () => {
  const { parseModelFile } = await import('../core.js');
  assert.equal(parseModelFile('{"version":3,"classes":["Talking"]}').version, 3);
  const two = '{"version":0,"note":"old"}\n{"version":3,"classes":["Talking","Fan"]}';
  assert.deepEqual(parseModelFile(two).classes, ['Talking', 'Fan']);
  assert.equal(parseModelFile('nonsense'), null);
});

// ----- who is talking -----
// a made-up voice: a pitch with a few harmonics, gliding a little like real speech
function voiceBlock(hz, k, rate = 48000) {
  const a = new Float32Array(2048), f = hz * (1 + 0.03 * Math.sin(k / 3));
  for (let i = 0; i < a.length; i++) {
    const t = i / rate;
    a[i] = 0.2 * Math.sin(2 * Math.PI * f * t) + 0.1 * Math.sin(4 * Math.PI * f * t) + 0.05 * Math.sin(6 * Math.PI * f * t);
  }
  return a;
}
function printOf(hz, blocks = 20) {
  const vp = new VoicePrint();
  for (let k = 0; k < blocks; k++) vp.push(voiceBlock(hz, k), 48000, 0.15, 0.01);
  return vp.take();
}
test('a voice print needs enough voice, and puts a low and a high voice far apart', () => {
  const vp = new VoicePrint();
  vp.push(voiceBlock(120, 0), 48000, 0.15, 0.01);
  assert.equal(vp.take(), null);                       // one block is too little to tell
  const quiet = new VoicePrint();
  for (let k = 0; k < 20; k++) quiet.push(voiceBlock(120, k), 48000, 0.003, 0.01);
  assert.equal(quiet.take(), null);                    // background hum is not a voice
  const low = printOf(110), high = printOf(220);
  assert.ok(Math.abs((high.pitch - low.pitch) - 12) < 1.5, `${low.pitch} ${high.pitch}`); // an octave is 12 semitones
});
test('lines from the same voice stay one voice; a different voice is a new one', () => {
  const t = new SpeakerTracker();
  assert.equal(t.assign(printOf(110)), 'A');
  assert.equal(t.assign(printOf(115)), 'A');
  assert.equal(t.assign(printOf(220)), 'B');
  assert.equal(t.assign(printOf(108)), 'A');
  assert.equal(t.assign(printOf(150)), 'C');
  assert.equal(t.assign(null), null);
  assert.equal(t.count, 3);
});

// ----- while you were away -----
test('coming back lists the alerts, your name and talking you missed', () => {
  const log = new AwayLog();
  log.note({ kind: 'alert', title: 'Door', level: 'attention', at: 0 }); // not away yet: not counted
  log.leave(1000);
  log.note({ kind: 'alert', title: 'Smoke or fire alarm', level: 'urgent', at: 60000 });
  log.note({ kind: 'name', text: 'Sam', at: 90000 });
  log.note({ kind: 'line', at: 91000 });
  log.note({ kind: 'line', at: 92000 });
  const s = log.back(5 * 60000);
  assert.equal(s.minutes, 5);
  assert.equal(s.urgent, true);
  const items = awayItems(s).map(i => i.text);
  assert.match(items[0], /Smoke or fire alarm at/);
  assert.match(items[1], /Someone said “Sam”/);
  assert.equal(items[2], '2 lines of talking');
  assert.equal(log.back(6 * 60000), null);              // already shown
  log.leave(0); log.note({ kind: 'line', at: 1 });
  assert.equal(log.back(5000), null);                   // a few seconds away is not "away"
});
test('the help text opens the messages app with the alarm written, and needs a number', () => {
  const link = helpMessageLink('+1 (555) 123-4567', 'Smoke or fire alarm', 0);
  assert.match(link, /^sms:\+15551234567\?&body=/);
  assert.match(decodeURIComponent(link), /heard "Smoke or fire alarm"/);
  assert.equal(helpMessageLink('', 'x', 0), '');
});

// ----- where a sound came from -----
// a noise burst reaching each microphone after its own delay (in samples)
function arrive(delays, n = 2048, seed = 7) {
  const noise = [];
  let s = seed;
  for (let i = 0; i < n + 80; i++) { s = (s * 16807) % 2147483647; noise.push(s / 2147483647 - 0.5); }
  // each microphone also has its own faint hiss, as real ones do
  return delays.map((d, m) => { let h = 1000 + m * 7919; return Float32Array.from({ length: n }, (_, i) => { h = (h * 16807) % 2147483647; return noise[i + 40 - d] + 0.03 * (h / 2147483647 - 0.5); }); });
}
test('two microphones: the side that hears it first is where it came from', () => {
  const left = soundDirection(arrive([0, 16]), 48000);   // right mic hears it 16 samples (0.33 ms) later
  const right = soundDirection(arrive([16, 0]), 48000);
  const ahead = soundDirection(arrive([0, 0]), 48000);
  assert.ok(left.angle < -45, String(left.angle));
  assert.ok(right.angle > 45, String(right.angle));
  assert.ok(Math.abs(ahead.angle) < 10, String(ahead.angle));
  assert.equal(directionWords(left).text, 'on your left');
  assert.equal(directionWords(right).arrow, '→');
});
test('one microphone copied to both sides gives no direction', () => {
  const [a] = arrive([0]);
  assert.equal(soundDirection([a, a], 48000), null);
  assert.equal(soundDirection([a], 48000), null);
});
test('four microphones also tell front from behind', () => {
  // [left front, left back, right front, right back]; from behind: back mics first
  const behind = soundDirection(arrive([4, 0, 4, 0]), 48000);
  const front = soundDirection(arrive([0, 4, 0, 4]), 48000);
  assert.equal(behind.behind, true);
  assert.equal(front.behind, false);
  assert.equal(directionWords(behind).text, 'behind you');
  assert.equal(directionWords(front).text, 'in front of you');
});
test('a line takes the usual direction of its moments, ignoring odd ones', () => {
  const t = new DirectionTrack();
  for (const a of [-60, -62, 40, -58, -61]) t.push({ angle: a, behind: null });
  assert.equal(t.take().angle, -60);
  assert.equal(t.take(), null);
});

// ----- night guard -----
test('night guard: only sounds worth waking for, and it gets stronger', () => {
  assert.ok(NIGHT_SOUNDS.includes('alarm') && NIGHT_SOUNDS.includes('baby') && !NIGHT_SOUNDS.includes('dog'));
  assert.equal(nightStage(0), 1);
  assert.equal(nightStage(31000), 2);
  assert.equal(nightStage(61000), 3);
});

// ----- speech practice -----
test('mouth shapes: the right shape scores high, a wrong one says what to fix', () => {
  const S = id => MOUTH_SHAPES.find(s => s.id === id);
  const open = mouthFeatures({ jawOpen: 0.55, mouthPucker: 0.05 });
  const round = mouthFeatures({ jawOpen: 0.1, mouthPucker: 0.7 });
  const smile = mouthFeatures({ jawOpen: 0.1, mouthSmileLeft: 0.6, mouthSmileRight: 0.5 });
  const closed = mouthFeatures({ jawOpen: 0.02, mouthPressLeft: 0.3, mouthPressRight: 0.3 });
  assert.ok(mouthScore(open, S('ah')).score >= 0.9);
  assert.ok(mouthScore(round, S('oo')).score >= 0.9);
  assert.ok(mouthScore(smile, S('ee')).score >= 0.9);
  assert.ok(mouthScore(closed, S('mbp')).score >= 0.9);
  const wrong = mouthScore(round, S('ah'));
  assert.ok(wrong.score < 0.5);
  assert.ok(['open your mouth wider', 'relax your lips, less forward'].includes(wrong.fix), wrong.fix);
  assert.ok(mouthScore(open, S('oo')).score < 0.5);
});
test('a shape must be held for a second to count, once', () => {
  const h = new HoldTimer(1000, 0.8);
  assert.equal(h.push(0.9, 0), false);
  assert.equal(h.push(0.5, 500), false);  // slipped: starts again
  assert.equal(h.push(0.9, 600), false);
  assert.equal(h.push(0.9, 1700), true);
  assert.equal(h.push(0.9, 2500), false); // already counted
});
test('loudness zones and the shape of the pitch', () => {
  assert.equal(loudnessZone(4).zone, 'none');
  assert.equal(loudnessZone(10).zone, 'quiet');
  assert.equal(loudnessZone(25).zone, 'good');
  assert.equal(loudnessZone(40).zone, 'loud');
  const up = Array.from({ length: 20 }, (_, i) => ({ t: i * 50, hz: 150 + i * 4 }));
  const down = Array.from({ length: 20 }, (_, i) => ({ t: i * 50, hz: 230 - i * 4 }));
  const flat = Array.from({ length: 20 }, (_, i) => ({ t: i * 50, hz: 180 + (i % 2) }));
  assert.equal(pitchShape(up).shape, 'rising');
  assert.equal(pitchShape(down).shape, 'falling');
  assert.equal(pitchShape(flat).shape, 'flat');
  assert.equal(pitchShape(up.slice(0, 3)), null);
});
test('say it: which words the phone understood', () => {
  const r = wordCheck('Can you help me, please?', 'can you help me pleas');
  assert.deepEqual(r.words.map(w => w.ok), [true, true, true, true, true]); // "pleas" is one letter off "please"
  const pair = wordCheck('fan', 'van');
  assert.equal(pair.score, 0);                                              // short words must be exact
  assert.equal(wordCheck('Thank you very much', 'thank you').score, 0.5);
});

test('field test: caption accuracy by condition, sound hit rate, false alerts and a CSV', () => {
  const at = Date.UTC(2026, 11, 12);
  const trials = [
    { kind: 'caption', cond: 'quiet', score: 1, target: FIELD_SENTENCES[0], heard: FIELD_SENTENCES[0], tester: 'T1', at },
    { kind: 'caption', cond: 'quiet', score: 0.8, target: 'x', heard: 'y', tester: 'T1', at },
    { kind: 'caption', cond: 'noise', score: 0.5, target: 'a, "b"', heard: 'b', tester: 'T2', at },
    { kind: 'sound', target: 'doorbell', alerts: ['doorbell'], latencyMs: 1200, tester: 'T1', at },
    { kind: 'sound', target: 'doorbell', alerts: [], latencyMs: null, tester: 'T1', at },
    { kind: 'sound', target: 'alarm', alerts: ['alarm', 'loud'], latencyMs: 2000, tester: 'T1', at },
    { kind: 'sound', target: 'none', alerts: ['dog'], latencyMs: null, tester: 'T1', at },
    { kind: 'sound', target: 'none', alerts: [], latencyMs: null, tester: 'T1', at },
  ];
  trials.push({ kind: 'feedback', rating: 5, comment: 'Love the arrows', tester: 'T1', at }, { kind: 'feedback', rating: 4, comment: '', tester: 'T2', at });
  const s = summarizeField(trials);
  assert.equal(s.feedback.rating, 4.5);
  assert.deepEqual(s.feedback.comments, ['Love the arrows']);
  assert.equal(s.caption.n, 3);
  assert.equal(s.caption.accuracy, 77);
  assert.equal(s.caption.byCond.quiet.accuracy, 90);
  assert.equal(s.caption.byCond.noise.n, 1);
  assert.equal(s.sound.byTarget.doorbell.hitRate, 50);
  assert.equal(s.sound.byTarget.doorbell.medianSeconds, 1.2);
  assert.equal(s.sound.byTarget.alarm.wrong, 1);
  assert.equal(s.sound.hitRate, 67);
  assert.equal(s.sound.quietTrials, 2);
  assert.equal(s.sound.falseAlerts, 1);
  const csv = fieldCSV(trials).split('\n');
  assert.equal(csv.length, 11);
  assert.match(csv[9], /feedback,T1,5\/5,Love the arrows/);
  assert.match(csv[3], /"a, ""b"""/);
  assert.match(csv[5], /,miss,$/);
  assert.match(csv[7], /false alert/);
});

test('private captions: sound is cut into utterances at pauses, with a little lead-in', () => {
  const seg = new SpeechSegmenter();
  const rate = 48000, block = n => new Float32Array(2048).map((_, i) => n * Math.sin(i / 3));
  const out = [];
  for (let i = 0; i < 40; i++) { const r = seg.push(block(0.001), rate); if (r) out.push(r); } // quiet room
  assert.equal(out.length, 0, 'silence is never sent to the model');
  for (let i = 0; i < 40; i++) { const r = seg.push(block(0.2), rate); if (r) out.push(r); } // ~1.7 s of talking
  for (let i = 0; i < 30; i++) { const r = seg.push(block(0.001), rate); if (r) out.push(r); } // pause
  assert.equal(out.length, 1, 'one utterance');
  assert.ok(out[0].seconds > 1.9 && out[0].seconds < 3.2, `about the talking plus lead-in and pause: ${out[0].seconds}`);
  const click = new SpeechSegmenter();
  let got = null;
  for (let i = 0; i < 20; i++) click.push(block(0.001), rate);
  for (let i = 0; i < 2; i++) got = click.push(block(0.3), rate) || got; // a 0.08 s click
  for (let i = 0; i < 30; i++) got = click.push(block(0.001), rate) || got;
  assert.equal(got, null, 'a click is too short to be speech');
  const long = new SpeechSegmenter({ maxSeconds: 2 });
  let cut = null;
  for (let i = 0; i < 80 && !cut; i++) cut = long.push(block(0.2), rate);
  assert.ok(cut && cut.seconds >= 2 && cut.seconds < 2.2, 'long talking is cut so captions keep coming');
  assert.equal(resampleTo16k(new Float32Array(4800), 48000).length, 1600);
});

test('private captions: words the model made up are dropped', () => {
  assert.equal(cleanAsrText(' [BLANK_AUDIO] '), '');
  assert.equal(cleanAsrText('Thank you.'), '');
  assert.equal(cleanAsrText('(music playing)'), '');
  assert.equal(cleanAsrText(' Can you meet me at three? '), 'Can you meet me at three?');
  assert.equal(cleanAsrText('okay okay okay okay okay'), 'okay');
  assert.equal(cleanAsrText('the bus the bus the bus the bus'), 'the bus');
  assert.equal(asrModelFor('en-GB').model, 'onnx-community/whisper-tiny.en');
  assert.deepEqual(asrModelFor('es-MX'), { model: 'onnx-community/whisper-tiny', language: 'spanish' });
});

test('catch me up: questions, plans and the main points of a conversation', () => {
  const t0 = 1_700_000_000_000;
  const said = [
    ['Ms. Park', 'Okay everyone, today we are starting the volcano project.'],
    ['Ms. Park', 'Each group builds a volcano model and writes a one page report on the volcano.'],
    ['Ms. Park', 'The volcano report is due next Friday.'],
    ['Jordan', 'Um yeah.'],
    ['Jordan', 'Sam, do you want to be in our group?'],
    ['Ms. Park', 'Bring cardboard and glue on Monday for the model.'],
    ['Jordan', 'I think the lava should be red.'],
    ['Ms. Park', 'Groups can have three people at most.'],
  ].map(([from, text], i) => ({ from, text, at: t0 + i * 30000 }));
  said.push({ tag: true, text: 'laughter', at: t0 }, { you: true, text: 'Sure!', at: t0 + 1 });
  const r = recap(said, { names: ['Sam'] });
  assert.equal(r.count, 8);
  assert.equal(r.minutes, 4);
  assert.deepEqual(r.questions.map(l => l.from), ['Jordan'], 'a question to you');
  assert.ok(r.plans.some(l => /Friday/.test(l.text)) && r.plans.some(l => /Monday/.test(l.text)), 'dates and things to bring');
  assert.ok(r.points.length >= 2 && !r.points.some(l => l.text === 'Um yeah.'), 'filler is not a main point');
  assert.ok(r.points.some(l => /volcano project|volcano model/.test(l.text)));
  assert.equal(r.people[0].name, 'Ms. Park');
  assert.ok(r.topics.includes('volcano'));
  const text = recapText(r);
  assert.match(text, /Questions:\n- Jordan: Sam, do you want/);
  assert.match(text, /Who talked: Ms\. Park \(5\), Jordan \(3\)/);
  assert.equal(recap([]).count, 0);
  assert.equal(recapText(recap([])), 'Nothing has been said yet.');
});

test('link phones: room codes, and the same speech heard by two phones shows once', () => {
  let i = 0;
  const code = makeRoomCode(() => (i++ * 0.137) % 1);
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(parseRoomCode(code.toLowerCase().split('').join(' ')), code, 'typed with spaces, lower case');
  assert.equal(parseRoomCode('abc'), null);
  assert.equal(parseRoomCode('H0USE1'), null, 'never valid: 0 and 1 are not in codes');
  assert.ok(sameSpeech('Can you pass the salt please', 'can you pass the salt'));
  assert.ok(!sameSpeech('Can you pass the salt please', 'The movie starts at nine'));
  const mine = [{ text: 'Can you pass the salt', at: 1000, level: 0.02 }];
  assert.equal(roomLineAction(mine, { text: 'Can you pass the salt please?', at: 2500, level: 0.1 }).action, 'replace', 'their phone was closer');
  assert.equal(roomLineAction(mine, { text: 'Can you pass the salt?', at: 2500, level: 0.01 }).action, 'skip', 'mine was clearer');
  assert.equal(roomLineAction(mine, { text: 'Can you pass the salt?', at: 20000, level: 0.1 }).action, 'show', 'said again later');
  assert.equal(roomLineAction(mine, { text: 'Dinner is ready', at: 1500 }).action, 'show');
  assert.equal(roomLineAction([{ text: 'Dinner is ready', at: 1000, from: 'Mom' }], { text: 'dinner is ready', at: 1200, level: 1 }).action, 'skip', 'two linked phones: first one wins');
});
