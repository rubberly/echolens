import { mergeSettings } from "../core.js";
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordErrors, evalWords, mixAtSnr, summarizeAccuracy, summarizeAlerts, accuracyCSV, needsTranslation, baseLang, recap, DEFAULT_SETTINGS } from '../core.js';
import { classNotesHTML, classNotesText, notesFileName } from '../notes.js';

test('word error rate: swaps, missing and extra words', () => {
  assert.deepEqual(wordErrors('The bus leaves at noon.', 'The bus leaves at noon'), { errors: 0, words: 5, wer: 0 });
  assert.equal(wordErrors('The bus leaves at noon.', 'the bus leave at noon').errors, 1, 'one swap');
  assert.equal(wordErrors('The bus leaves at noon.', 'the bus at noon').errors, 1, 'one missing');
  assert.equal(wordErrors('The bus leaves at noon.', 'oh the bus leaves at noon today').errors, 2, 'two extra');
  assert.equal(wordErrors('Ready in ten minutes', 'ready in 10 minutes').errors, 0, 'digits count as words');
  assert.equal(wordErrors('Hello there', '').errors, 2, 'nothing heard');
  assert.deepEqual(evalWords("It's COLD, isn't it?"), ["it's", 'cold', "isn't", 'it']);
});

test('noise is mixed at the asked level and never clips', () => {
  const speech = Float32Array.from({ length: 1600 }, (_, i) => Math.sin(i / 5) * 0.2);
  const noise = Float32Array.from({ length: 400 }, (_, i) => (i % 2 ? 1 : -1) * 0.3);
  const mixed = mixAtSnr(speech, noise, 0);
  const rms = x => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
  const left = mixed.map((v, i) => v - speech[i]);
  assert.ok(Math.abs(rms(left) - rms(speech)) < 0.02, '0 dB: noise as loud as speech');
  assert.ok(Math.max(...mixAtSnr(speech, noise, -20).map(Math.abs)) <= 0.9901);
});

test('accuracy summary: by room, by voice, the gap and the speed', () => {
  const rows = [
    { voice: 'a', cond: 'quiet', errors: 0, words: 10, ms: 500, seconds: 2 },
    { voice: 'b', cond: 'quiet', errors: 2, words: 10, ms: 700, seconds: 2 },
    { voice: 'a', cond: 'crowd', errors: 1, words: 10, ms: 600, seconds: 2 },
    { voice: 'b', cond: 'crowd', errors: 5, words: 10, ms: 900, seconds: 2 },
  ];
  const s = summarizeAccuracy(rows, [{ id: 'a', label: 'Voice A' }, { id: 'b', label: 'Voice B' }]);
  assert.equal(s.accuracy, 80);
  assert.deepEqual(s.byCond.map(g => [g.id, g.accuracy]), [['quiet', 90], ['crowd', 70]]);
  assert.deepEqual(s.byVoice.map(g => [g.label, g.accuracy]), [['Voice A', 95], ['Voice B', 65]]);
  assert.equal(s.gap.points, 30);
  assert.equal(s.gap.worst.label, 'Voice B');
  assert.equal(s.delayMs, 650);
  assert.equal(s.speed, 3);
  assert.equal(summarizeAccuracy([]).accuracy, null);
});

test('sound alert summary: caught, wrong alerts and false alerts', () => {
  const s = summarizeAlerts([
    { target: 'alarm', fired: ['alarm'] }, { target: 'alarm', fired: [] }, { target: 'doorbell', fired: ['doorbell', 'phone'] },
    { target: 'none', fired: [], seconds: 30 }, { target: 'none', fired: ['dog'], seconds: 30 },
  ]);
  assert.equal(s.catchRate, 67);
  assert.deepEqual(s.byType.alarm, { n: 2, caught: 1 });
  assert.equal(s.wrongType, 1);
  assert.equal(s.falseAlerts, 1);
  assert.equal(s.negMinutes, 1);
  assert.match(accuracyCSV([{ voice: 'a', cond: 'quiet', said: 'Say "hi"', heard: 'hi', errors: 1, words: 2 }]), /"Say ""hi"""/);
});

test('translation only between different languages', () => {
  assert.equal(needsTranslation('en-US', 'en'), false);
  assert.equal(needsTranslation('es-MX', 'en'), true);
  assert.equal(needsTranslation('en-US', ''), false);
  assert.equal(baseLang('zh-CN'), 'zh');
  assert.equal(DEFAULT_SETTINGS.translateTo, '', 'off unless chosen');
});

test('class notes: recap first, then every line, safely escaped', () => {
  const lines = [
    { text: 'Okay everyone, the science fair is next Friday at six.', at: Date.UTC(2026, 11, 14, 15, 0), from: 'Ms. Park' },
    { text: 'Sam, can you bring the poster?', at: Date.UTC(2026, 11, 14, 15, 1), from: 'Ms. Park' },
    { tag: true, text: 'laughter', at: Date.UTC(2026, 11, 14, 15, 2) },
    { text: 'Yes, I will.', at: Date.UTC(2026, 11, 14, 15, 2), you: true },
    { text: '<script>alert(1)</script> is not code', at: Date.UTC(2026, 11, 14, 15, 3), from: 'Jordan' },
  ];
  const r = recap(lines, { names: ['Sam'] });
  const html = classNotesHTML({ lines, r, at: lines[0].at });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /Questions asked/);
  assert.match(html, /bring the poster/);
  assert.match(html, /Dates, times and things to bring/);
  assert.match(html, /\[laughter\]/);
  assert.match(html, /<b>Me<\/b>Yes, I will\./);
  assert.ok(!html.includes('<script>alert'), 'caption text is escaped');
  assert.match(classNotesText({ lines, r }), /Everything that was said:[\s\S]*Ms\. Park: Sam, can you bring the poster\?/);
  assert.match(notesFileName(new Date(2026, 11, 14, 9, 5).getTime()), /^Sightline notes 2026-12-14 0905\.html$/);
});

import { asrModelFor } from '../core.js';
import { SPEECH_LANGS, TRANSLATE_LANGS } from '../languages.js';
test('every language: full lists, right base codes, the right Whisper model', () => {
  assert.ok(SPEECH_LANGS.length >= 80 && TRANSLATE_LANGS.length >= 70);
  assert.equal(new Set(SPEECH_LANGS.map(l => l[0])).size, SPEECH_LANGS.length, 'no duplicates');
  assert.equal(baseLang('fil-PH'), 'fil');
  assert.equal(baseLang('zh-TW'), 'zh-Hant');
  assert.equal(needsTranslation('zh-CN', 'zh-Hant'), true, 'simplified to traditional Chinese');
  assert.deepEqual(asrModelFor('en-US', 'base'), { model: 'onnx-community/whisper-base.en', language: null });
  assert.deepEqual(asrModelFor('vi-VN', 'tiny'), { model: 'onnx-community/whisper-tiny', language: 'vietnamese' });
  assert.equal(asrModelFor('zu-ZA').language, null, 'a language Whisper lacks is detected from the speech');
  assert.equal(DEFAULT_SETTINGS.asrSize, 'auto');
});

import { cleanAsrText } from '../core.js';
test('Whisper loops are cut back to one, real speech is kept', () => {
  assert.equal(cleanAsrText('We know that '.repeat(40) + 'we kn'), 'We know that');
  assert.equal(cleanAsrText('Turn left. Thank you. Thank you. Thank you. Thank you.'), 'Turn left. Thank you.');
  assert.equal(cleanAsrText('Yes yes yes I know'), 'Yes yes yes I know', 'a word said three times is real');
  assert.equal(cleanAsrText('The bus the bus leaves at noon'), 'The bus the bus leaves at noon');
});

import { makeLock, checkLock } from '../lablock.js';
test('lab password without GitHub: only a salted hash is kept, and it checks', async () => {
  const lock = await makeLock('locktest99', 1000);
  assert.ok(!JSON.stringify(lock).includes('locktest99'));
  assert.equal(await checkLock(lock, 'locktest99'), true);
  assert.equal(await checkLock(lock, 'locktest98'), false);
  assert.notEqual((await makeLock('locktest99', 1000)).hash, lock.hash, 'a new salt every time');
});

import { trainHome, readyToTrain, framesFor, QUIET } from '../home-train.js';
import { soundTypeProbs, TrainedEvents, isIgnoredNoise, denseScores } from '../core.js';
test('Train my home: learns your doorbell and your fan, on the phone', () => {
  const frame = (i, j) => [[i, 0.9], [j, 0.4]];
  const rec = (cls, i, j) => ({ cls, frames: Array.from({ length: 12 }, (_, k) => frame(i, j + (k % 3))) });
  const recs = [rec(QUIET, 500, 10), rec(QUIET, 500, 11), rec('Doorbell or knock', 377, 20), rec('Doorbell or knock', 377, 21), rec('Fan or air conditioning', 80, 30)];
  assert.equal(readyToTrain(recs), true);
  assert.equal(readyToTrain(recs.slice(0, 3)), false, 'one doorbell recording is not enough');
  const m = trainHome(recs);
  assert.deepEqual(m.classes.sort(), [QUIET, 'Doorbell or knock'].sort(), 'the fan had only one recording, so it waits');
  assert.equal(m.roles['Doorbell or knock'].alert, 'doorbell');
  const ev = new TrainedEvents({ now: () => 0 });
  const door = denseScores(frame(377, 21));
  ev.push(m, soundTypeProbs(m, door));
  assert.ok(ev.push(m, soundTypeProbs(m, door)).alerts.includes('doorbell'), 'your doorbell raises the doorbell alert');
  assert.equal(isIgnoredNoise(m, soundTypeProbs(m, door)), false);
  // short sounds keep only the loud moments
  assert.equal(framesFor('Doorbell or knock', { frames: [[[1, 1]], [[2, 1]], [[3, 1]], [[4, 1]], [[5, 1]]], levels: [0.001, 0.001, 0.2, 0.001, 0.001] }).length, 1);
  assert.equal(framesFor(QUIET, { frames: [[[1, 1]], [[2, 1]]], levels: [0.01, 0.01] }).length, 2);
});

test('Train my home: a steady sound like running water is kept, silence is not', () => {
  const f = n => Array.from({ length: n }, (_, i) => [[i, 1]]);
  assert.equal(framesFor('Water running', { frames: f(14), levels: Array(14).fill(0.05) }).length, 14);
  assert.equal(framesFor('Water running', { frames: f(4), levels: Array(4).fill(0.0001) }).length, 0);
});

import { autoLabel, autoRecordings } from '../core.js';
test('Automatic training: the sound AI labels each half second, unsure moments are left out', () => {
  assert.equal(autoLabel([{ name: 'Doorbell', score: 0.7 }, { name: 'Speech', score: 0.65 }]), 'Doorbell or knock');
  assert.equal(autoLabel([{ name: 'Speech', score: 0.8 }]), 'Talking');
  assert.equal(autoLabel([{ name: 'Television', score: 0.5 }]), 'TV or music');
  assert.equal(autoLabel([{ name: 'Silence', score: 0.9 }]), 'Quiet room');
  assert.equal(autoLabel([{ name: 'Whoosh, swoosh, swish', score: 0.45 }]), null);
  assert.equal(autoLabel([{ name: 'Speech', score: 0.4 }]), null, 'not sure enough it is talking');
  const r = autoRecordings({ Talking: Array(40).fill([[0, 1]]), Dog: Array(5).fill([[1, 1]]) });
  assert.ok(r.length >= 2 && r.every(x => x.cls === 'Talking' && x.auto), 'under 3 seconds of a sound is not used');
});

import * as gen from '../tools/gen-sounds.mjs';
test('Generated training sounds: every kind is made, varies by seed, and is the same for the same seed', () => {
  for (const k of gen.KINDS) {
    const a = gen.make(k, 1, 2), b = gen.make(k, 2, 2), a2 = gen.make(k, 1, 2);
    assert.equal(a.length, 32000);
    assert.ok(a.every(Number.isFinite) && Math.max(...a.map(Math.abs)) <= 1, k + ' stays in range');
    assert.deepEqual(Array.from(a.slice(0, 50)), Array.from(a2.slice(0, 50)), k + ' repeats for the same seed');
    assert.notDeepEqual(Array.from(a.slice(0, 2000)), Array.from(b.slice(0, 2000)), k + ' differs by seed');
  }
  const m = JSON.parse(fs.readFileSync(new URL('../voice-model.json', import.meta.url)));
  assert.equal(m.source, 'generated');
  for (const k of [...gen.KINDS, 'Talking']) assert.ok(m.classes.includes(k), 'the site training knows ' + k);
});

import { plainEnglish, emergencyTextLink, SHOW_CARDS } from '../core.js';
test('Plain English: idioms get their meaning, hard words a simpler one, ordinary speech nothing', () => {
  const a = plainEnglish("Don't worry, it's a piece of cake. Let's take a rain check on the appointment.");
  assert.deepEqual(a.notes.map(n => n.phrase), ['piece of cake', 'take a rain check']);
  assert.deepEqual(a.words, [{ word: 'appointment', simple: 'meeting time' }]);
  assert.deepEqual(plainEnglish('I want to go home now.'), { notes: [], words: [] });
  assert.equal(plainEnglish('She’s under the weather').notes[0].means, 'a little sick', 'curly apostrophes and case');
});
test('Emergency: a Text 911 link says you are Deaf and what was heard; the Interpreter and Emergency cards exist', () => {
  const l = emergencyTextLink('Smoke or fire alarm', Date.UTC(2026, 0, 1, 3, 0));
  assert.ok(l.startsWith('sms:911?&body='));
  assert.match(decodeURIComponent(l), /Deaf.*Smoke or fire alarm.*address/);
  assert.ok(SHOW_CARDS.some(c => c.label === 'Interpreter') && SHOW_CARDS.some(c => c.label === 'Emergency'));
});

// ---------- Words to know, fixing captions, beeping alarms (December 18) ----------
import { fixWords, newWordsIn, wordsToKnowList, BeepDetector, beepWindow, clinkNotAlarm } from '../core.js';
import { make as makeSound } from '../tools/gen-sounds.mjs';

test('words to know fix near-misses of names and class words', () => {
  const W = ['Jayden', 'photosynthesis', 'Ms. Park'];
  assert.equal(fixWords('Jaden can you bring the poster', W), 'Jayden can you bring the poster');
  assert.equal(fixWords('we studied photo synthesis today', W), 'we studied photosynthesis today');
  assert.equal(fixWords('ms park said the price is right', W), 'Ms. Park said the price is right');
});
test('words to know leave everyday words alone', () => {
  const W = ['Bryce', 'Mason', 'Ella'];
  assert.equal(fixWords('the price is right', W), 'the price is right');
  assert.equal(fixWords('they put it all away', W), 'they put it all away');
  assert.equal(fixWords('', W), '');
  assert.equal(fixWords('nothing to fix', []), 'nothing to fix');
});
test('a corrected line adds its new words, and the list is tidy', () => {
  assert.deepEqual(newWordsIn('jaden can bring the poster', 'Jayden can bring the poster'), ['Jayden']);
  assert.deepEqual(wordsToKnowList(' Jayden, jayden ,, photosynthesis\nMs. Park '), ['Jayden', 'photosynthesis', 'Ms. Park']);
});

const RATE = 16000;
const fires = (x) => { const d = new BeepDetector(); for (let s = 0; s + 15600 <= x.length; s += 8000) if (d.push(x.subarray(s, s + 15600), RATE)) return true; return false; };
test('beeping alarms: a T3 smoke alarm and an alarm clock are caught', () => {
  const n = 4 * RATE, sq = (t, f) => Math.sign(Math.sin(2 * Math.PI * f * t)) * 0.5;
  const smoke = new Float32Array(n), clock = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / RATE; smoke[i] = (t % 4 < 1.5 && t % 1 < 0.5) ? sq(t, 3100) : 0; clock[i] = (t % 1 < 0.5 && t % 0.125 < 0.07) ? sq(t, 2048) * 0.8 : 0; }
  assert.ok(fires(smoke)); assert.ok(fires(clock));
  assert.ok(beepWindow(smoke.subarray(0, 15600), RATE).hz > 2900);
});
test('beeping alarms: talking, music and noise do not set it off', () => {
  for (const f of fs.readdirSync('media/eval').filter(f => f.endsWith('.wav')).slice(0, 20)) {
    const b = fs.readFileSync('media/eval/' + f), d = b.indexOf('data') + 8, x = new Float32Array((b.length - d) >> 1);
    for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(d + 2 * i) / 32768;
    assert.equal(fires(x), false, f);
  }
  for (const k of ['TV or music', 'Fan or air conditioning', 'Doorbell or knock', 'Siren or car horn']) for (let s = 1; s <= 5; s++) assert.equal(fires(makeSound(k, 500 + s, 4)), false, `${k} ${s}`);
});
test('the sound AI hearing dishes holds back a beep alarm', () => {
  assert.equal(clinkNotAlarm([{ categoryName: 'Dishes, pots, and pans', score: 0.6 }, { categoryName: 'Alarm', score: 0.1 }]), true);
  assert.equal(clinkNotAlarm([{ categoryName: 'Smoke detector, smoke alarm', score: 0.5 }]), false);
});

// ---------- Learning from fixes, searching saved conversations ----------
import { learnFixes, rememberFixes, applyFixes, searchHistory } from '../core.js';
test('a fix is learned word by word, and new words added after it are left out', () => {
  assert.deepEqual(learnFixes('bring your fizz ed clothes', 'bring your phys ed clothes'), [{ from: 'fizz', to: 'phys' }]);
  assert.deepEqual(learnFixes('the volcano is due on wensday', 'The volcano is due on Wednesday, Mr. Okafor said'), [{ from: 'wensday', to: 'Wednesday' }]);
  assert.deepEqual(learnFixes('same words', 'same words'), []);
});
test('learned fixes are used next time; everyday words only after two fixes', () => {
  let f = rememberFixes([], learnFixes('bring your fizz ed clothes', 'bring your phys ed clothes'));
  f = rememberFixes(f, learnFixes('i want to go their', 'I want to go there'));
  assert.equal(applyFixes('Fizz ed is at nine. Go their now', f), 'Phys ed is at nine. Go their now');
  f = rememberFixes(f, learnFixes('sit their', 'sit there'));
  assert.equal(applyFixes('Fizz ed is at nine. Go their now', f), 'Phys ed is at nine. Go there now');
  assert.equal(f.find(x => x.from === 'their').n, 2);
  assert.equal(applyFixes('nothing', []), 'nothing');
});
test('saved conversations can be searched, with the matching bit shown', () => {
  const items = [{ id: 1, text: 'hello\nMs. Park: the volcano project is due Wednesday' }, { id: 2, text: 'lunch plans' }];
  const r = searchHistory(items, 'VOLCANO');
  assert.equal(r.length, 1);
  assert.equal(r[0].snippet.slice(r[0].at, r[0].at + r[0].len), 'volcano');
  assert.equal(searchHistory(items, '').length, 2);
});

import { logSound } from '../core.js';
test('sounds it heard: kept for a day, a sound that goes on is one entry with a count', () => {
  const t = Date.parse('2026-12-18T15:00:00Z');
  let log = logSound([], { type: 'doorbell', at: t }, t);
  log = logSound(log, { type: 'doorbell', at: t + 20e3 }, t + 20e3);
  log = logSound(log, { type: 'alarm', at: t + 60e3, dir: 'on your left' }, t + 60e3);
  assert.equal(log.length, 2);
  assert.equal(log[0].n, 2);
  assert.equal(log[1].dir, 'on your left');
  assert.equal(logSound(log, { type: 'dog', at: t + 25 * 3600e3 }, t + 25 * 3600e3).length, 1, 'older than a day is dropped');
});

test('beeping alarms: a low-tone (520 Hz) smoke alarm is caught, even in noise', () => {
  const n = 6 * RATE, x = new Float32Array(n), noise = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / RATE, k = t % 4; x[i] = (k < 1.5 && k % 1 < 0.5) ? Math.sign(Math.sin(2 * Math.PI * 520 * t)) * 0.5 : 0; noise[i] = Math.sin(i * 12.9898) * 43758.5453 % 1 * 0.1; }
  assert.ok(fires(x));
  assert.ok(fires(x.map((v, i) => v + noise[i])));
});

test('feel the music: finds a 120 BPM kick drum, and nothing in quiet or steady sound', async () => {
  const { BeatDetector } = await import('../core.js');
  const RATE = 44100, BLOCK = 2048, secs = 8;
  const run = (gen) => {
    const d = new BeatDetector(); let beats = 0;
    for (let b = 0; b * BLOCK < secs * RATE; b++) {
      const blk = new Float32Array(BLOCK);
      for (let i = 0; i < BLOCK; i++) { const n = b * BLOCK + i; blk[i] = gen(n / RATE, n); }
      if (d.push(blk, RATE, (b * BLOCK / RATE) * 1000)) beats++;
    }
    return { beats, bpm: d.bpm };
  };
  const hiss = (n) => (Math.sin(n * 12.9898) * 43758.5453 % 1) * 0.004;
  const kick = run((t, n) => { const k = t % 0.5; return 0.6 * Math.exp(-k / 0.06) * Math.sin(2 * Math.PI * 60 * k) + hiss(n); });
  assert.ok(kick.beats >= 13 && kick.beats <= 17, `beats ${kick.beats}`);
  assert.ok(kick.bpm >= 108 && kick.bpm <= 132, `bpm ${kick.bpm}`);
  assert.equal(run((t, n) => hiss(n)).beats, 0);
  assert.ok(run((t) => 0.3 * Math.sin(2 * Math.PI * 80 * t)).beats <= 1); // a steady hum is not a beat
});

test('how people sound: happy, upset, joking, or nothing', async () => {
  const { moodOf } = await import('../core.js');
  assert.equal(moodOf('Yay, we won! This is awesome'), 'happy');
  assert.equal(moodOf('Stop it, I hate this'), 'upset');
  assert.equal(moodOf('Are you kidding me?'), 'upset');
  assert.equal(moodOf('I was just kidding'), 'joking');
  assert.equal(moodOf('Sure, see you at four', true), 'joking'); // laughter right before
  assert.equal(moodOf('Open your books to page 12'), '');
});

test('talking speed: slow, normal, fast, then paused', async () => {
  const { paceOf } = await import('../core.js');
  const at = (secs, words) => Array.from({ length: secs }, (_, i) => ({ at: i * 1000, n: words }));
  assert.equal(paceOf(at(10, 1), 9500).label, 'slow');   // 60 words a minute
  assert.equal(paceOf(at(10, 2.4), 9500).label, 'normal');
  assert.equal(paceOf(at(10, 4), 9500).label, 'fast');   // 240 words a minute
  assert.equal(paceOf(at(10, 2), 15000).label, 'paused');
  assert.equal(paceOf([], 1000).label, '');
});

// ---------- ambient sound ----------
import { AmbientMeter, AMBIENT_TYPES, ambientAffecting } from '../core.js';
const amb = (pairs) => pairs.map(([categoryName, score]) => ({ categoryName, score }));
test('ambient: quiet music shows small, loud music grows, and it fades out smoothly', () => {
  const m = new AmbientMeter();
  let r; for (let i = 0; i < 6; i++) r = m.push(amb([['Music', 0.2]]));
  assert.equal(r.kind, 'music');
  const quiet = r.level;
  for (let i = 0; i < 6; i++) r = m.push(amb([['Music', 0.7]]));
  assert.ok(r.level > quiet + 0.3, `${r.level} vs ${quiet}`);
  r = m.push([]); assert.equal(r.kind, 'music', 'one silent half second does not make it blink off');
  for (let i = 0; i < 30; i++) r = m.push([]);
  assert.equal(r.kind, null);
});
test('ambient: crowd chatter shows as other voices; one person talking does not', () => {
  const m = new AmbientMeter();
  let r; for (let i = 0; i < 6; i++) r = m.push(amb([['Speech', 0.9]]));
  assert.equal(r.kind, null);
  for (let i = 0; i < 6; i++) r = m.push(amb([['Hubbub, speech noise, speech babble', 0.5], ['Speech', 0.6]]));
  assert.equal(r.kind, 'chatter');
});
test('ambient: only the strongest sound shows, and it does not flip back and forth', () => {
  const m = new AmbientMeter();
  let r; for (let i = 0; i < 6; i++) r = m.push(amb([['Music', 0.6], ['Crowd', 0.2]]));
  assert.equal(r.kind, 'music');
  for (let i = 0; i < 3; i++) r = m.push(amb([['Music', 0.45], ['Crowd', 0.5]]));
  assert.equal(r.kind, 'music', 'a slightly stronger crowd does not take over');
  for (let i = 0; i < 12; i++) r = m.push(amb([['Music', 0.05], ['Crowd', 0.6]]));
  assert.equal(r.kind, 'chatter');
});
test('ambient: sirens and alarms are never background noise', () => {
  const m = new AmbientMeter();
  let r; for (let i = 0; i < 8; i++) r = m.push(amb([['Siren', 0.8], ['Music', 0.5]]));
  assert.equal(r.kind, null);
  for (let i = 0; i < 8; i++) r = m.push(amb([['Smoke detector, smoke alarm', 0.7], ['Music', 0.6]]));
  assert.equal(r.kind, null);
  assert.ok(Object.values(AMBIENT_TYPES).every(t => t.label && t.warn && t.classes.length));
});
test('ambient: a warning only when it is loud and someone is talking or captions are unsure', () => {
  assert.equal(ambientAffecting(0.8, {}), false);
  assert.equal(ambientAffecting(0.3, { talking: true }), false);
  assert.equal(ambientAffecting(0.8, { talking: true }), true);
  assert.equal(ambientAffecting(0.8, { unsure: true }), true);
});

// ---------- Knocking ----------
import { KnockDetector, isKnocking, knockScore } from '../core.js';
const KR = 48000;
function knockAudio(sec, times, { bg = 0.003, amp = 0.25, tau = 0.012, long = false } = {}) {
  let x = 7; const r = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296 * 2 - 1; };
  const a = new Float32Array(Math.round(sec * KR));
  for (let i = 0; i < a.length; i++) a[i] = r() * bg;
  for (const t of times) {
    const s0 = Math.round(t * KR), len = Math.round((long ? 0.5 : 0.06) * KR);
    for (let i = 0; i < len && s0 + i < a.length; i++) a[s0 + i] += amp * (long ? 1 : Math.exp(-i / KR / tau)) * (0.6 * r() + 0.4 * Math.sin(2 * Math.PI * 180 * i / KR));
  }
  return a;
}
function knockRun(a) { const d = new KnockDetector(), out = []; for (let i = 0; i < a.length; i += 2048) { const r = d.push(a.subarray(i, i + 2048), KR); if (r) out.push(r); } return out; }

test('knocking: a burst of 2 to 4 knocks is heard, once, even quiet or in a noisy room', () => {
  assert.equal(knockRun(knockAudio(4, [1, 1.3, 1.6])).map(r => r.knocks).join(), '3');
  assert.equal(knockRun(knockAudio(4, [1, 1.35])).map(r => r.knocks).join(), '2', '"knock knock"');
  assert.equal(knockRun(knockAudio(4, [1, 1.3, 1.6], { amp: 0.03 })).length, 1, 'quiet knocks');
  assert.equal(knockRun(knockAudio(4, [1, 1.25, 1.5, 1.75], { bg: 0.03 })).length, 1, 'noisy room');
});
test('knocking: one bang, footsteps, typing and long sounds are not knocking', () => {
  assert.equal(knockRun(knockAudio(4, [1])).length, 0, 'one bang');
  assert.equal(knockRun(knockAudio(8, Array.from({ length: 12 }, (_, i) => 0.5 + i * 0.5), { amp: 0.15, tau: 0.02 })).length, 0, 'footsteps keep going');
  assert.equal(knockRun(knockAudio(6, Array.from({ length: 30 }, (_, i) => 0.5 + i * 0.17 + ((i * 7) % 5) * 0.02), { amp: 0.05, tau: 0.004 })).length, 0, 'typing');
  assert.equal(knockRun(knockAudio(4, [1, 1.8], { long: true })).length, 0, 'long sounds');
});
test('knocking: over talking or music it needs the sound AI to hear a knock too', () => {
  assert.equal(isKnocking({ knocks: 3 }, {}), true, 'three clear knocks in a quiet room');
  assert.equal(isKnocking({ knocks: 2 }, {}), false, 'two taps alone could be anything');
  assert.equal(isKnocking({ knocks: 2 }, { knock: 0.06 }), true);
  assert.equal(isKnocking({ knocks: 4 }, { speech: 0.8 }), false, 'sharp sounds in words');
  assert.equal(isKnocking({ knocks: 4 }, { speech: 0.8, knock: 0.2 }), true);
  assert.equal(isKnocking({ knocks: 3 }, { music: 0.6 }), false);
  assert.equal(isKnocking(null, { knock: 0.9 }), false);
  assert.equal(knockScore([{ categoryName: 'Knock', score: 0.12 }, { categoryName: 'Speech', score: 0.9 }]), 0.12);
});

// ---------- Picking up quiet voices ----------
import { SpeechSegmenter, normalizeSpeech } from '../core.js';
test('private captions hear a quiet voice across the room, but not a steady fan', () => {
  let s = 11; const r = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 * 2 - 1; };
  const rate = 16000, y = new Float32Array(rate * 6);
  for (let i = 0; i < y.length; i++) y[i] = r() * 0.0015; // the microphone's own hiss
  for (let i = rate * 2; i < rate * 4; i++) y[i] += 0.009 * Math.sin(2 * Math.PI * 180 * i / rate) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * i / rate)); // a quiet voice, 2 s
  const seg = new SpeechSegmenter(); let heard = 0;
  for (let i = 0; i < y.length; i += 1024) { const u = seg.push(y.subarray(i, i + 1024), rate); if (u) heard += u.seconds; }
  assert.ok(heard >= 1.5, 'heard ' + heard);
  const fan = new SpeechSegmenter(); let lp = 0, n = 0;
  for (let k = 0; k < 30 * rate; k += 1024) { const b = new Float32Array(1024); for (let i = 0; i < 1024; i++) { lp = lp * 0.9 + r() * 0.1; b[i] = lp * 0.04; } if (fan.push(b, rate)) n++; }
  assert.equal(n, 0, 'a steady fan starts nothing');
});
test('a quiet voice is made louder for Whisper, up to 20 times, without clipping', () => {
  const q = Float32Array.from({ length: 1600 }, (_, i) => 0.005 * Math.sin(i / 5));
  const out = normalizeSpeech(q);
  const pk = Math.max(...out.map(Math.abs));
  assert.ok(pk > 0.09 && pk <= 0.95, 'peak ' + pk);
  const loud = Float32Array.from({ length: 1600 }, (_, i) => 0.5 * Math.sin(i / 5));
  assert.equal(normalizeSpeech(loud), loud, 'already loud: left alone');
  const spike = Float32Array.from({ length: 1600 }, (_, i) => (i === 10 ? 0.9 : 0.003 * Math.sin(i / 5)));
  assert.ok(Math.max(...normalizeSpeech(spike).map(Math.abs)) <= 0.95, 'never clips');
});

// ---------- Music from a phone speaker, and alerts split over several names ----------
test('music beats are felt from a phone speaker across the room (no bass, quiet), but not from a fan', async () => {
  const { BeatDetector } = await import('../core.js');
  const RATE = 48000, BLOCK = 2048;
  let s = 9; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 * 2 - 1; };
  const song = (t) => { const k = t % 1, sn = (t + 0.5) % 1, hh = t % 0.25;
    return 0.5 * Math.exp(-k / 0.07) * Math.sin(2 * Math.PI * 60 * k) + 0.35 * Math.exp(-sn / 0.09) * rnd() + 0.08 * Math.exp(-hh / 0.02) * rnd() + 0.15 * Math.sin(2 * Math.PI * 110 * t); };
  const run = (gen) => { const d = new BeatDetector(); let beats = 0; for (let b = 0; b * BLOCK < 8 * RATE; b++) { const blk = new Float32Array(BLOCK); for (let i = 0; i < BLOCK; i++) blk[i] = gen((b * BLOCK + i) / RATE); if (d.push(blk, RATE, b * BLOCK / RATE * 1000)) beats++; } return { beats, bpm: d.bpm }; };
  let l1 = 0, l2 = 0; const a = 1 - Math.exp(-2 * Math.PI * 300 / RATE);
  const phone = run((t) => { const x = song(t); l1 += a * (x - l1); l2 += a * (l1 - l2); return (x - l2) * 0.04 + rnd() * 0.003; });
  assert.ok(phone.beats >= 11 && phone.beats <= 17, 'beats ' + phone.beats);
  assert.ok(phone.bpm >= 105 && phone.bpm <= 135, 'bpm ' + phone.bpm);
  let lp = 0; assert.ok(run(() => { lp = lp * 0.95 + rnd() * 0.05; return lp * 0.2; }).beats <= 1, 'a fan is not music');
});
test('alerts: a phone split over "Telephone" and "Ringtone" counts as one, and a long quieter alarm still alerts', async () => {
  const { SoundAlerter } = await import('../core.js');
  let t = 0; const al = new SoundAlerter({ now: () => t });
  const ring = [{ categoryName: 'Telephone', score: 0.22 }, { categoryName: 'Ringtone', score: 0.16 }];
  let fired = []; for (let i = 0; i < 3; i++) { t += 500; fired = fired.concat(al.push(ring, { phone: true })); }
  assert.deepEqual(fired.map(f => f.type), ['phone']);
  const al2 = new SoundAlerter({ now: () => t }); fired = [];
  for (let i = 0; i < 8; i++) { t += 500; fired = fired.concat(al2.push([{ categoryName: 'Smoke detector, smoke alarm', score: 0.15 }], { alarm: true })); }
  assert.deepEqual(fired.map(f => f.type), ['alarm'], 'quiet but it keeps going');
  const al3 = new SoundAlerter({ now: () => t }); fired = [];
  for (let i = 0; i < 8; i++) { t += 500; fired = fired.concat(al3.push([{ categoryName: 'Smoke detector, smoke alarm', score: i % 3 ? 0.02 : 0.15 }], { alarm: true })); }
  assert.equal(fired.length, 0, 'a short weak blip is not an alarm');
  const al4 = new SoundAlerter({ now: () => t }); fired = [];
  for (let i = 0; i < 8; i++) { t += 500; fired = fired.concat(al4.push([{ categoryName: 'Doorbell', score: 0.2 }], { doorbell: true })); }
  assert.equal(fired.length, 0, 'the long rule is only for sounds that keep going');
});
test('knocking is said at the third knock, without waiting for the knocking to stop', () => {
  const a = knockAudio(5, [1, 1.3, 1.6, 1.9, 2.2]);
  const d = new KnockDetector(); let at = -1;
  for (let i = 0; i < a.length && at < 0; i += 2048) if (d.push(a.subarray(i, i + 2048), KR)) at = (i + 2048) / KR;
  assert.ok(at > 1.6 && at < 1.9, 'said at ' + at + ' s (third knock at 1.6 s)');
});
test('private captions: a steady loud noise (fridge, traffic) never holds "talking" on, so speech over it is written quickly', () => {
  let s = 5; const r = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 * 2 - 1; };
  const rate = 16000, y = new Float32Array(rate * 10); let lp = 0;
  for (let i = 0; i < y.length; i++) { lp = lp * 0.8 + r() * 0.2; y[i] = lp * 0.08; } // a loud hum from the start
  for (let i = rate * 4; i < rate * 6; i++) y[i] += 0.12 * Math.sin(2 * Math.PI * 200 * i / rate) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * i / rate)); // 2 s of voice
  const seg = new SpeechSegmenter(); const cuts = [];
  for (let i = 0; i < y.length; i += 1024) { const u = seg.push(y.subarray(i, i + 1024), rate); if (u) cuts.push({ at: (i + 1024) / rate, secs: u.seconds }); }
  assert.ok(cuts.some(c => c.at > 6 && c.at < 7.2 && c.secs < 4), 'the speech comes out within about a second: ' + JSON.stringify(cuts));
});
test('music without singing counts as music (guitar, piano, drums), but bells, typing and heartbeats do not', async () => {
  const { musicScore } = await import('../core.js');
  const c = (n, s) => ({ categoryName: n, score: s });
  assert.ok(musicScore([c('Music', 0.12), c('Guitar', 0.2), c('Plucked string instrument', 0.15), c('Speech', 0.05)]) >= 0.25, 'instrumental guitar');
  assert.ok(musicScore([c('Music', 0.1), c('Electronic music', 0.12), c('Drum', 0.1), c('Techno', 0.08)]) >= 0.25, 'electronic');
  assert.ok(musicScore([c('Music', 0.7), c('Singing', 0.4)]) >= 0.7, 'a song');
  assert.ok(musicScore([c('Doorbell', 0.5), c('Bell', 0.3), c('Computer keyboard', 0.4), c('Typing', 0.3), c('Heart sounds, heartbeat', 0.2), c('Speech', 0.9)]) < 0.1, 'not music');
  assert.ok(musicScore([c('Music', 0.02), c('Piano', 0.03), c('Drum', 0.02)]) < 0.1, 'tiny scores do not add up');
});
test('privacy: captions stay on the phone by default; online only if you picked it yourself', () => {
  assert.equal(mergeSettings(null).engine, 'phone');
  assert.equal(mergeSettings({ engine: 'browser' }).engine, 'phone', 'the old default moves to private');
  assert.equal(mergeSettings({ engine: 'browser', onlineOk: true }).engine, 'browser', 'a choice you made is kept');
});
