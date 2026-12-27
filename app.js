import {
  mergeSettings, parseNames, findName, highlightParts, SoundAlerter, Tagger, UnclearWatch, LoudDetector,
  Transcript, SOUND_TYPES, speechScore, speechErrorMessage, QUICK_PHRASES, SHOW_CARDS, DEMO_SCRIPT,
  DEFAULT_SHOW_CARD, timeLabel, isUnsure, clamp, lineToText, VoiceFeel, wordTaps, voicing, voiceBuzz,
  BeatDetector, moodOf, paceOf, pitchShape, VOICE_TAP_MS, AmbientMeter, AMBIENT_TYPES, ambientAffecting, ROOMS, DEFAULT_ROOMS, SpeechGate, soundTypeProbs, TALKING, YAMNET_CLASSES, roleOf, TrainedEvents, isIgnoredNoise, parseModelFile,
  VoicePrint, SpeakerTracker, AwayLog, awayItems, helpMessageLink,
  soundDirection, directionWords, DirectionTrack, NIGHT_SOUNDS, nightStage,
  recap, recapText, makeRoomCode, parseRoomCode, roomLineAction, sameSpeech, capitalize,
  baseLang, needsTranslation, plainEnglish, emergencyTextLink,
  BeepDetector, KnockDetector, knockScore, isKnocking, clinkNotAlarm, fixWords, wordsToKnowList, newWordsIn,
  learnFixes, rememberFixes, applyFixes, searchHistory, logSound } from './core.js';
import { classNotesHTML, classNotesText, notesFileName } from './notes.js';
import { SPEECH_LANGS, TRANSLATE_LANGS } from './languages.js';
import { MediaCaptions, timeStamp } from './media-captions.js';
import { HOME_KEY, HOME_SOUNDS, HOME_IGNORE, QUIET, NEED, loadRecs, saveRecs, readyToTrain, trainHome, recordFrames, framesFor, autoTrain } from './home-train.js';
import { PrivateASR } from './private-asr.js';
import { RoomLink } from './room.js';

const MP_VERSION = '1.3.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@${MP_VERSION}`;
const YAMNET_URL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite';
const KEY = 'echolens.settings';
const HKEY = 'echolens.history';
const SOUND_LOG_KEY = 'echolens.soundLog'; // kinds of sound and times only, last 24 hours
const VOICE_MODEL_KEY = 'echolens.voiceModel'; // written by the training lab

const $ = id => document.getElementById(id);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const canVibrate = typeof navigator.vibrate === 'function';

// ---------- settings ----------
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode or full */ } }
let S = mergeSettings(loadJSON(KEY));
function save() { saveJSON(KEY, S); }
// The app's own screens in Spanish: picked in Settings, or the phone's language when it's Spanish
function uiLang() { return S.uiLang || (/^es/i.test(navigator.language || '') ? 'es' : 'en'); }
const translator = { obj: null, key: '', pairs: new Map(), detector: null }; // set up by setupTranslator() below
if (uiLang() === 'es') import('./i18n.js').then(m => m.startSpanish()).catch(() => {});

const transcript = new Transcript();
const alerter = new SoundAlerter();
const tagger = new Tagger();
const beeps = new BeepDetector();
const knocks = new KnockDetector(); // knocking: the sound AI often misses it, so a check of its own
const voice = new VoiceFeel();
const unclear = new UnclearWatch();
const loud = new LoudDetector();
const voicePrint = new VoicePrint();
const speakers = new SpeakerTracker();
const away = new AwayLog();
const dirLine = new DirectionTrack();   // where the words of the current line came from
const dirRecent = new DirectionTrack(); // where the latest sounds came from (alerts)
const state = {
  listening: false, demo: false, demoTimers: [],
  recog: null, recogWanted: false, restarts: [],
  audio: null, classifier: null, classifierState: 'idle', micShared: true,
  wakeLock: null, sessionStart: 0, speaking: false, alertTimer: 0, torchBusy: false,
  voiceAt: 0, alertBuzzUntil: 0, dotTimer: 0, lipMode: false, buzzing: false, lipShown: 0, lipScore: { got: 0, missed: 0 }, mlTalk: false, mlTop: '',
  voiceSet: new Set(), voiceNames: {}, urgentTimer: 0,
};

// ---------- small helpers ----------
let noticeTimer = 0;
function notice(text, { action, onAction, sticky = false, tone = 'warn' } = {}) {
  clearTimeout(noticeTimer);
  if (!text) { $('notice').hidden = true; return; }
  $('noticeText').textContent = text;
  $('notice').className = 'notice ' + tone;
  const b = $('noticeAction');
  b.hidden = !action;
  if (action) { b.textContent = action; b.onclick = () => { notice(null); onAction(); }; }
  $('notice').hidden = false;
  if (!sticky) noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 9000);
}

function useIcon(el, id) { el.setAttribute('href', '#' + id); }

function setStatus() {
  const st = $('status');
  st.className = 'status';
  let text = 'Paused';
  if (state.demo) { st.classList.add('on', 'demo'); text = 'Demo'; }
  else if (state.listening) { st.classList.add('on'); text = 'Listening'; }
  $('statusText').textContent = text;
  const on = state.listening || state.demo;
  $('mainBtn').classList.toggle('on', on);
  document.body.classList.toggle('listening', on);
  $('mainLabel').textContent = on ? (state.demo ? 'Stop' : 'Pause') : 'Start';
  $('mainBtn').setAttribute('aria-label', on ? (state.demo ? 'Stop the demo' : 'Pause listening') : 'Start listening');
  useIcon($('mainIcon'), on ? (state.demo ? 'i-stop' : 'i-pause') : 'i-mic');
  renderWatch();
}

function renderWatch() {
  let t;
  if (!S.soundAlerts) t = 'Sound alerts are off';
  else if (state.classifierState === 'loading') t = 'Getting sound alerts ready…';
  else if (state.classifierState === 'failed') t = 'Offline: alerts for loud noises only';
  else if (state.listening && !state.micShared) t = 'Sound alerts wait while captions run';
  else {
    const names = Object.entries(SOUND_TYPES)
      .filter(([k]) => S.alertTypes[k] && !['loud', 'name', 'speech'].includes(k))
      .map(([, d]) => d.title.toLowerCase());
    if (S.alertTypes.name && S.names.length) names.push('your name');
    t = names.length ? 'Alerts: ' + names.join(', ') : 'No sound alerts chosen';
  }
  $('watchText').textContent = t;
}

function applyLook() {
  document.body.dataset.theme = S.theme;
  const root = document.documentElement.style;
  root.setProperty('--cap-size', S.textSize + 'px');
  root.setProperty('--cap-weight', S.boldText ? '700' : '400');
  document.querySelector('meta[name="theme-color"]').content =
    S.theme === 'light' ? '#f3efe6' : S.theme === 'contrast' ? '#000000' : '#141311';
}

// ---------- captions ----------
const captionsEl = $('captions');
// Captions follow the newest words unless you scroll back to read; then a "New words" button appears.
let follow = true;
captionsEl.addEventListener('scroll', () => {
  follow = captionsEl.scrollHeight - captionsEl.scrollTop - captionsEl.clientHeight < 60;
  if (follow) $('jumpBtn').hidden = true;
}, { passive: true });
function scrollDown(force) {
  if (force || follow) { captionsEl.scrollTop = captionsEl.scrollHeight; follow = true; $('jumpBtn').hidden = true; }
  else $('jumpBtn').hidden = false;
}
$('jumpBtn').addEventListener('click', () => scrollDown(true));

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function fillLineEl(p, line) {
  p.textContent = '';
  if (line.tag) {
    p.append(el('span', 'txt', `[${line.text}]`), el('span', 'time', timeLabel(line.at)));
    return;
  }
  // a small header row: who said it, where from, when
  const meta = el('span', 'meta');
  p.appendChild(meta);
  meta.appendChild(el('span', 'time', timeLabel(line.at))); // shown last (CSS order); first in the text for screen readers' "when, who, what"
  if (line.you) meta.appendChild(el('span', 'who', 'You'));
  const dw = !line.you && !line.tag && S.direction ? directionWords(line.dir) : null;
  if (line.you) { /* label added above */ }
  else if (line.from) {
    const chip = el('span', 'who from-chip', line.from + (line.typed ? ' (typed)' : ''));
    chip.title = 'From their phone';
    meta.appendChild(chip);
  } else if (line.voice && voicesShown()) {
    const chip = el('button', 'voice-chip v-' + line.voice, voiceLabel(line.voice));
    chip.setAttribute('aria-label', `${voiceLabel(line.voice)}. Tap to name this voice`);
    chip.addEventListener('click', () => nameVoice(line.voice));
    meta.appendChild(chip);
    p.classList.add('v-' + line.voice);
  }
  if (dw) {
    const arrow = el('span', 'dir-arrow', dw.arrow);
    arrow.setAttribute('aria-label', `From ${dw.text}`);
    arrow.title = dw.text;
    meta.appendChild(arrow);
  }
  const txt = el('span', 'txt');
  const shown = !line.you && line.trans && translator.obj ? line.trans : line.text;
  if (line.you) txt.textContent = line.text;
  else {
    for (const part of highlightParts(shown, activeNames())) {
      if (part.name) txt.appendChild(el('mark', 'name-hit', part.text));
      else txt.appendChild(document.createTextNode(part.text));
    }
  }
  p.appendChild(txt);
  if (shown !== line.text) { const o = el('span', 'orig', line.text); o.lang = baseLang(S.language); p.appendChild(o); txt.lang = baseLang(S.translateTo); }
  if (!line.you && translator.obj && line.transOf !== line.text) translateLine(line, p);
  const tone = !line.you && S.voiceTone ? line.tone || '' : '';
  p.classList.toggle('loud', tone === 'loud');
  p.classList.toggle('quiet', tone === 'quiet');
  if (tone) p.appendChild(el('span', 'tone-tag', tone === 'loud' ? 'said loudly' : 'said quietly'));
  const mood = !line.you && S.moods ? MOODS[line.mood] : null;
  if (mood) { const m = el('span', 'mood-tag', `${mood[0]} ${mood[1]}`); m.title = 'A guess from their words'; p.appendChild(m); }
  if (!line.you && !line.tag && S.plainEnglish && baseLang(S.language) === 'en') {
    const pe = plainEnglish(shown);
    if (pe.notes.length || pe.words.length) {
      const box = el('span', 'plain');
      for (const n of pe.notes) box.appendChild(el('span', 'plain-note', `“${n.phrase}” means: ${n.means}`));
      if (pe.words.length) box.appendChild(el('span', 'plain-note', pe.words.map(w => `${w.word} = ${w.simple}`).join(' · ')));
      p.appendChild(box);
    }
  }
  const unsure = !line.you && S.showUnsure && isUnsure(line.confidence);
  if (unsure && line.at && Date.now() - line.at < 15000) state.unsureAt = Date.now();
  p.classList.toggle('unsure', unsure);
  if (unsure) p.appendChild(el('span', 'unsure-tag', 'may be wrong'));
}

// Tap a line to fix a word. The fix is kept in the transcript (and the saved conversation),
// and new words go into Words to know so the captions get them right next time.
let fixing = null;
// Learn from a fix: new words become words to know, and each change is remembered for next time.
function learnFrom(before, after) {
  const add = newWordsIn(before, after);
  if (add.length) S.myWords = wordsToKnowList([...(S.myWords || []), ...add]);
  const pairs = learnFixes(before, after);
  if (pairs.length) S.myFixes = rememberFixes(S.myFixes, pairs);
  if (add.length || pairs.length) { save(); $('wordsInput').value = (S.myWords || []).join(', '); renderFixes(); }
}
function renderFixes() {
  const list = $('fixesList'), fixes = S.myFixes || [];
  $('fixesBox').hidden = !fixes.length;
  list.textContent = '';
  for (const f of fixes.slice().reverse()) {
    const li = el('li');
    li.append(el('span', 'fix-from', f.from), el('span', 'fix-arrow', ' → '), el('span', 'fix-to', f.to), el('span', 'fix-n', f.n > 1 ? ` (${f.n} times)` : ''));
    const rm = el('button', 'secondary small', 'Remove');
    rm.setAttribute('aria-label', `Remove the fix ${f.from} to ${f.to}`);
    rm.addEventListener('click', () => { S.myFixes = (S.myFixes || []).filter(x => x.from !== f.from); save(); renderFixes(); });
    li.appendChild(rm);
    list.appendChild(li);
  }
}
$('fixesClear').addEventListener('click', () => { S.myFixes = []; save(); renderFixes(); });

// Floating captions: a small always-on-top window (Document Picture-in-Picture, Chrome and Edge on computers)
// that shows the last few lines while you use another app.
let pipWin = null;
function floatLabel() { $('floatBtn').textContent = pipWin ? 'Close the floating captions' : 'Float captions over other apps'; }
async function floatCaptions() {
  if (pipWin) { pipWin.close(); return; }
  if (!('documentPictureInPicture' in window)) { $('floatNote').textContent = 'This browser can\'t float a window. It works in Chrome and Edge on a computer.'; return; }
  try { pipWin = await window.documentPictureInPicture.requestWindow({ width: 560, height: 220 }); }
  catch (err) { $('floatNote').textContent = 'The floating window couldn\'t open: ' + err.message; return; }
  const d = pipWin.document, cs = getComputedStyle(document.body);
  d.title = 'Sightline captions';
  const font = d.createElement('link'); font.rel = 'stylesheet'; font.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap';
  const st = d.createElement('style');
  st.textContent = `html,body{margin:0;height:100%;background:${cs.getPropertyValue('--bg')};color:${cs.getPropertyValue('--text')};font-family:'Atkinson Hyperlegible',system-ui,sans-serif}
#c{height:100%;overflow:auto;padding:10px 14px;box-sizing:border-box;font-size:${Math.max(20, Math.min(34, S.textSize))}px;line-height:1.3}
p{margin:0 0 6px}.who{color:${cs.getPropertyValue('--accent-text')};font-weight:700;margin-right:.4em}.tag{color:${cs.getPropertyValue('--muted')}}.int{color:${cs.getPropertyValue('--muted')}}
.empty{color:${cs.getPropertyValue('--muted')};font-size:18px}`;
  d.head.append(font, st);
  const box = d.createElement('div'); box.id = 'c'; box.setAttribute('aria-live', 'polite'); d.body.appendChild(box);
  const upd = () => {
    box.textContent = '';
    const lines = [...$('lines').querySelectorAll('.line')].slice(-4);
    for (const p of lines) {
      const q = d.createElement('p'), who = p.querySelector('.who, .voice-chip');
      if (p.classList.contains('tag')) q.className = 'tag';
      if (who) { const w = d.createElement('span'); w.className = 'who'; w.textContent = who.textContent; q.appendChild(w); }
      q.appendChild(d.createTextNode((p.querySelector('.txt') || p).textContent));
      box.appendChild(q);
    }
    const it = $('interim').textContent;
    if (it) { const q = d.createElement('p'); q.className = 'int'; q.textContent = it; box.appendChild(q); }
    if (!box.childNodes.length) { const q = d.createElement('p'); q.className = 'empty'; q.textContent = state.listening ? 'Listening…' : 'Captions show here when Sightline is listening.'; box.appendChild(q); }
    box.scrollTop = box.scrollHeight;
  };
  const mo = new MutationObserver(upd);
  mo.observe($('lines'), { childList: true, subtree: true, characterData: true });
  mo.observe($('interim'), { childList: true, subtree: true, characterData: true });
  upd();
  pipWin.addEventListener('pagehide', () => { mo.disconnect(); pipWin = null; floatLabel(); });
  floatLabel();
}
$('floatBtn').addEventListener('click', floatCaptions);
if (!('documentPictureInPicture' in window)) { $('floatBtn').hidden = true; $('floatNote').hidden = true; }
$('lines').addEventListener('click', (e) => {
  if (e.target.closest('button, a, .voice-chip')) return;
  const p = e.target.closest('.line');
  if (!p || p.classList.contains('tag') || p.classList.contains('you')) return;
  if (window.getSelection && String(window.getSelection()).length) return; // selecting text, not tapping
  const line = transcript.lines.find(l => l.at === Number(p.dataset.at) && !l.tag);
  if (!line) return;
  fixing = { line, p };
  $('fixIn').value = line.text;
  $('fixNote').textContent = line.from ? `From ${line.from}'s phone. The fix is kept on this phone.` : '';
  open($('fixDlg'));
  $('fixIn').focus();
});
$('fixForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!fixing) return;
  const { line, p } = fixing;
  const now = $('fixIn').value.replace(/\s+/g, ' ').trim();
  if (now && now !== line.text) {
    if ($('fixRemember').checked) learnFrom(line.text, now);
    line.text = now; line.fixed = true; line.confidence = 1; delete line.trans; delete line.transOf;
    fillLineEl(p, line);
    if (state.sessionStart) saveSession(); // only a conversation that was really listened to
  }
  fixing = null;
  close($('fixDlg'));
});

let lastLineEl = null;
function addLineEl(line, extraCls = '') {
  $('emptyState').hidden = true;
  if (lastLineEl && !line.tag) lastLineEl.classList.remove('latest');
  const p = el('p', 'line ' + extraCls);
  p.dataset.at = line.at;
  if (line.tag) p.classList.add('tag');
  else p.classList.add('latest');
  if (line.you) p.classList.add('you');
  if (line.newTurn) p.classList.add('turn');
  fillLineEl(p, line);
  $('lines').appendChild(p);
  if (!line.tag) lastLineEl = p;
  while ($('lines').children.length > 300) $('lines').firstChild.remove();
  scrollDown(false);
  renderF2F();
  renderLip();
  return p;
}

// ---------- who is talking ----------
// Labels only appear once two different voices have been heard: one voice needs no label.
function voicesShown() { return S.voices && state.voiceSet.size >= 2; }
function voiceLabel(id) { return state.voiceNames[id] || `Voice ${id}`; }
function nameVoice(id) {
  $('voiceNameIn').value = state.voiceNames[id] || '';
  $('voiceNameTitle').textContent = `Who is Voice ${id}?`;
  $('voiceDlg').dataset.voice = id;
  open($('voiceDlg'));
  $('voiceNameIn').focus();
}
$('voiceNameForm').addEventListener('submit', e => {
  e.preventDefault();
  const id = $('voiceDlg').dataset.voice, name = $('voiceNameIn').value.trim().slice(0, 24);
  if (name) state.voiceNames[id] = name; else delete state.voiceNames[id];
  close($('voiceDlg'));
  rerenderLines();
});
function forgetVoices() { speakers.reset(); voicePrint.reset(); state.voiceSet = new Set(); state.voiceNames = {}; }

function addTag(text, alerted) {
  if (!text) return;
  const line = transcript.addTag(text);
  if (line) addLineEl(line, alerted ? 'alerted' : '');
}

function onInterim(text) {
  if (state.speaking) return;
  transcript.setInterim(text);
  $('interim').textContent = transcript.interim;
  $('f2fInterim').textContent = transcript.interim;
  if (text) heardWords();
  scrollDown(false);
  checkName(text);
  renderLip();
}

function onFinal(text, confidence, demoTone, demoVoice) {
  if (state.speaking) return;
  if (S.myFixes && S.myFixes.length) text = applyFixes(text, S.myFixes);
  if (S.myWords && S.myWords.length) text = fixWords(text, S.myWords);
  if (state.asrOn) renderPrivateInterim();
  // a linked phone already sent these words: it's the same speech, so show it once
  const twin = room.linked && [...transcript.lines].slice(-10).reverse().find(l => l.from && Date.now() - l.at < 6000 && sameSpeech(l.text, text));
  if (twin) {
    $('interim').textContent = ''; $('f2fInterim').textContent = '';
    if ((state.lineLevel || 0) > (twin.level || 0)) {
      // this phone heard it better: its words replace theirs, and go to the other phones
      Object.assign(twin, { text: capitalize(String(text).trim()), confidence, level: state.lineLevel, from: undefined, typed: false });
      const p = [...$('lines').children].find(x => Number(x.dataset.at) === twin.at);
      if (p) fillLineEl(p, twin);
      room.send(twin.text, { level: twin.level });
    }
    return;
  }
  const r = transcript.addFinal(text, confidence);
  $('interim').textContent = '';
  $('f2fInterim').textContent = '';
  if (!r) return;
  heardWords();
  // how it was said: from the voice's loudness while these words were spoken
  const tone = demoTone !== undefined ? demoTone : (state.audio ? voice.takeTone() : '');
  if (!r.replaced || tone) r.line.tone = tone;
  r.line.mood = moodOf(r.line.text, laughedJustNow());
  if (!r.replaced) { paceEvents.push({ at: Date.now(), n: r.line.text.split(/\s+/).filter(Boolean).length }); if (paceEvents.length > 40) paceEvents.shift(); }
  if (state.music) flowLyrics(text);
  // who said it: a new voice also starts a new block, even without a pause
  let newVoice = false;
  if (!r.replaced) {
    const dir = S.direction ? dirLine.take() : null;
    if (dir) r.line.dir = dir;
    let id = null;
    if (demoVoice !== undefined) id = demoVoice;
    else if (S.voices && state.audio) {
      const print = voicePrint.take();
      if (print && dir) print.angle = dir.angle;
      id = speakers.assign(print);
    }
    if (id) {
      const prev = [...transcript.lines].reverse().find(l => l !== r.line && !l.tag && !l.you);
      if (prev && prev.voice && prev.voice !== id) r.line.newTurn = true;
      r.line.voice = id;
      const before = state.voiceSet.size;
      state.voiceSet.add(id);
      newVoice = before < 2 && state.voiceSet.size >= 2;
    }
    away.note({ kind: 'line', at: r.line.at });
    r.line.level = state.lineLevel || 0;
    room.send(r.line.text, { level: r.line.level });
  } else { voicePrint.reset(); const d = S.direction ? dirLine.take() : null; if (d && !r.line.dir) r.line.dir = d; }
  if (newVoice && S.voices) { rerenderLines(); checkName(text); return; }
  if (r.replaced && lastLineEl) { fillLineEl(lastLineEl, r.line); renderF2F(); renderLip(); }
  else addLineEl(r.line);
  checkName(text);
}

// How people sound: a face beside the line (a guess from the words and laughter just before).
const MOODS = { happy: ['😊', 'sounds happy'], upset: ['😠', 'sounds upset'], joking: ['😜', 'joking'] };
function laughedJustNow() { // the line just before this one was [laughter], a moment ago
  const prev = transcript.lines[transcript.lines.length - 2];
  return !!prev && prev.tag && /laugh/i.test(prev.text) && Date.now() - prev.at < 5000;
}
// Talking speed: words a minute over the last few seconds, or "paused".
const paceEvents = [];
const PACE_WORDS = { slow: 'Talking slowly', normal: 'Normal speed', fast: 'Talking fast', paused: 'Paused' };
function renderPace() {
  const p = $('pace');
  const on = S.pace && (state.listening || state.demo) && !state.night;
  const r = on ? paceOf(paceEvents, Date.now()) : { label: '' };
  p.hidden = !r.label;
  if (!r.label) return;
  p.className = 'pace ' + r.label;
  $('paceText').textContent = PACE_WORDS[r.label];
  $('paceFill').style.width = r.label === 'paused' ? '0%' : Math.min(100, Math.round(r.wpm / 2.4)) + '%';
}
setInterval(renderPace, 1000);
// Flowing lyrics on the music screen: each word grows with how loud the singing was.
const levelRing = [];
function flowLyrics(text) {
  const box = $('musicLyrics');
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const L = levelRing.length;
  words.forEach((w, i) => {
    const lv = L ? levelRing[Math.floor(i * L / words.length)] : 0.05;
    const s = el('span', '', w);
    s.style.fontSize = Math.round(20 + Math.min(1, Math.sqrt(lv) * 2.2) * 32) + 'px';
    s.style.animationDelay = (i * 140) + 'ms';
    box.appendChild(s);
  });
  while (box.children.length > 9) box.firstChild.remove();
}

function heardWords() {
  state.voiceAt = Date.now();
  unclear.words();
  $('unclear').hidden = true;
}

// The demo uses "Alex" if you haven't told Sightline your name.
function activeNames() { return state.demo && !S.names.length ? ['Alex'] : S.names; }

function checkName(text) {
  if (!S.alertTypes.name || !activeNames().length) return;
  const hit = findName(text, activeNames());
  if (hit && alerter.fire('name')) { raiseAlert('name', hit); away.note({ kind: 'name', text: hit, at: Date.now() }); }
}

function rerenderLines() {
  $('lines').textContent = '';
  lastLineEl = null;
  for (const l of transcript.lines) addLineEl(l);
  $('emptyState').hidden = transcript.lines.length > 0;
}

// ---------- alerts ----------
function buzz(pattern) {
  if (S.vibrate && canVibrate) { try { navigator.vibrate(pattern); } catch { /* ignore */ } }
}

// For partial hearing: a loud, low (520 Hz) square-wave beep in the fire-alarm rhythm (three beeps, a pause),
// the pitch low-frequency smoke alarms use because people with hearing loss hear it best.
// While it plays, sound alerts ignore what the mic hears, so the phone doesn't set itself off.
const LOUD_ALARM = { hz: 520, maxMs: 180000 };
function loudAlarmCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!state.loudCtx) { try { state.loudCtx = new AC(); } catch { return null; } }
  if (state.loudCtx.state === 'suspended') state.loudCtx.resume().catch(() => {});
  return state.loudCtx;
}
function startLoudAlarm(ms = LOUD_ALARM.maxMs) {
  stopLoudAlarm();
  const ctx = loudAlarmCtx();
  if (!ctx) return false;
  const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
  const osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = LOUD_ALARM.hz; osc.connect(gain);
  const t0 = ctx.currentTime + 0.05, cycle = 4; // 0.5 s on, 0.5 off, three times, then 1.5 s quiet
  for (let c = 0; c * cycle < ms / 1000; c++) {
    for (let b = 0; b < 3; b++) {
      const on = t0 + c * cycle + b;
      gain.gain.setValueAtTime(0.9, on); gain.gain.setValueAtTime(0, on + 0.5);
    }
  }
  osc.start(t0); osc.stop(t0 + ms / 1000);
  state.loud = { osc, gain };
  state.selfSoundUntil = Date.now() + ms + 1500;
  osc.onended = () => { if (state.loud && state.loud.osc === osc) stopLoudAlarm(); };
  return true;
}
// A soft, low two-note chime for the other alerts (doorbell, your name...), for people who hear some sound.
function playChime() {
  const ctx = loudAlarmCtx();
  if (!ctx) return false;
  const t0 = ctx.currentTime + 0.03;
  [[440, 0], [330, 0.28]].forEach(([hz, at]) => {
    const g = ctx.createGain(), o = ctx.createOscillator();
    o.type = 'triangle'; o.frequency.value = hz; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(0.7, t0 + at + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + at + 0.5);
    o.start(t0 + at); o.stop(t0 + at + 0.55);
  });
  state.chimeAt = Date.now();
  state.selfSoundUntil = Math.max(state.selfSoundUntil || 0, Date.now() + 2000);
  return true;
}
// How you hear, from setup or Settings. Hard of hearing turns on sound for alerts and makes captions a little smaller.
const HEARING_NOTES = {
  deaf: 'Alerts buzz and flash. Nothing plays out loud.',
  hoh: 'Alerts also make sound: a loud low alarm for smoke alarms and sirens, and a soft chime for the doorbell, your name and other alerts. Captions are a little smaller. You can change each one in Settings.',
};
function setHearing(kind) {
  S.hearing = kind;
  const hoh = kind === 'hoh';
  S.loudAlarm = hoh; S.alertChime = hoh;
  if (hoh && S.textSize === 30) S.textSize = 26;
  if (!hoh && S.textSize === 26) S.textSize = 30;
  if (hoh) loudAlarmCtx(); // unlock sound while we have the tap
  save(); applyLook(); renderHearing();
  if ($('optLoudAlarm')) { $('optLoudAlarm').checked = S.loudAlarm; $('optChime').checked = S.alertChime; }
}
// The phone asks whether you have a smoke alarm made for Deaf people (strobe light or bed shaker), and urges one if not.
function setStrobe(v) { S.strobeAlarm = v; save(); renderStrobe(); }
function renderStrobe() {
  document.querySelectorAll('[data-strobe]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.strobe === S.strobeAlarm)));
  document.querySelectorAll('[data-strobe-yes]').forEach(p => { p.hidden = S.strobeAlarm !== 'yes'; });
  document.querySelectorAll('[data-strobe-no]').forEach(p => { p.hidden = S.strobeAlarm !== 'no'; });
}
function renderHearing() {
  document.querySelectorAll('[data-hearing]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.hearing === S.hearing)));
  document.querySelectorAll('[data-hearing-note]').forEach(p => { p.textContent = HEARING_NOTES[S.hearing] || ''; });
}
function stopLoudAlarm() {
  const l = state.loud;
  state.loud = null;
  if (l) { try { l.gain.gain.cancelScheduledValues(0); l.gain.gain.value = 0; l.osc.stop(); } catch { /* already stopped */ } try { l.osc.disconnect(); l.gain.disconnect(); } catch { /* ignore */ } }
  if (state.selfSoundUntil > Date.now()) state.selfSoundUntil = Date.now() + 1500; // let the room go quiet first
}

function flashScreen(level) {
  const f = $('flash');
  f.className = 'flash ' + level;
  void f.offsetWidth;
  f.classList.add('go');
  setTimeout(() => f.classList.remove('go'), 1300);
}

function raiseAlert(type, name) {
  if (type === 'alarm' && state.alarmTest) alarmTestHeard();
  const def = SOUND_TYPES[type];
  const nightSound = state.night && NIGHT_SOUNDS.includes(type);
  if (!def || (state.night ? !nightSound : !S.alertTypes[type])) return;
  const lvl = def.level;
  const dw = type !== 'name' && S.direction ? directionWords(recentDirection()) : null;
  useIcon($('alertIcon'), def.icon);
  $('alertTitle').textContent = type === 'name' && name ? `Someone said “${name}”` : def.title;
  $('alertDetail').textContent = `${type === 'name' ? 'In the captions below' : def.detail}${dw ? ' · ' + dw.text : ''} · ${timeLabel(Date.now())}`;
  $('alertDir').hidden = !dw;
  if (dw) { $('alertDir').textContent = dw.arrow; $('alertDir').setAttribute('aria-label', `From ${dw.text}`); }
  if (type !== 'name') { try { saveJSON(SOUND_LOG_KEY, logSound(loadJSON(SOUND_LOG_KEY), { type, at: Date.now(), dir: dw ? dw.text : '' })); } catch { /* storage full */ } }
  if ($('homeMap').open) renderHomeMap();
  notifyWatch(type === 'name' && name ? `Someone said “${name}”` : def.title, dw ? `${def.detail}, ${dw.text}` : def.detail, lvl, def.vibrate, type);
  if (lvl === 'urgent' && S.loudAlarm) startLoudAlarm();
  else if (S.alertChime) playChime();
  if (state.night) { nightAlarm(type, def, dw); return; }
  const a = $('alert');
  a.className = 'alert ' + lvl;
  a.hidden = false;
  scrollDown(false);
  clearTimeout(state.alertTimer);
  if (lvl !== 'urgent') state.alertTimer = setTimeout(() => { a.hidden = true; }, 8000);
  if (type !== 'name') away.note({ kind: 'alert', title: dw ? `${def.title} (${dw.text})` : def.title, level: lvl, at: Date.now() });
  // urgent: keeps buzzing and flashing every 8 seconds until you tap "I've seen it" (up to 3 minutes),
  // and offers to text the person you chose in Settings
  const help = lvl === 'urgent' ? helpMessageLink(S.helpNumber, def.title, Date.now()) : '';
  $('alertHelp').hidden = !help;
  if (help) { $('alertHelp').href = help; $('alertHelp').textContent = `Text ${S.helpName || 'my help contact'}`; }
  $('alert911').hidden = !(lvl === 'urgent' && S.show911);
  if (lvl === 'urgent' && S.show911) $('alert911').href = emergencyTextLink(def.title, Date.now());
  $('alertClose').textContent = lvl === 'urgent' ? 'I\'ve seen it' : 'OK';
  clearInterval(state.urgentTimer);
  if (lvl === 'urgent') {
    let n = 0;
    state.urgentTimer = setInterval(() => {
      if (a.hidden || ++n > 22) { clearInterval(state.urgentTimer); stopLoudAlarm(); return; }
      buzz(def.vibrate);
      if (S.flash) flashScreen(lvl);
      if (S.torch) blinkTorch(4);
    }, 8000);
  }
  buzz(def.vibrate);
  state.alertBuzzUntil = Date.now() + def.vibrate.reduce((a, b) => a + b, 0) + 300; // voice taps wait
  if (S.flash) flashScreen(lvl);
  if (S.torch) blinkTorch(lvl === 'urgent' ? 4 : 2);
  if (def.tag) addTag(def.tag, true);
}

// Blink the camera light: a visual alert you can see across a room or with the phone face down.
async function blinkTorch(times) {
  if (state.torchBusy || !navigator.mediaDevices) return;
  state.torchBusy = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (!caps.torch) throw new Error('no torch');
    for (let i = 0; i < times; i++) {
      await track.applyConstraints({ advanced: [{ torch: true }] });
      await new Promise(r => setTimeout(r, 260));
      await track.applyConstraints({ advanced: [{ torch: false }] });
      await new Promise(r => setTimeout(r, 200));
    }
  } catch {
    $('torchNote').textContent = 'This phone or browser can\'t blink the camera light. Screen flash and vibration still work.';
  } finally {
    if (stream) stream.getTracks().forEach(t => t.stop());
    state.torchBusy = false;
  }
}

// ---------- speech recognition (captions) ----------
function startRecognition() {
  if (!SR || !S.captions) return false;
  if (state.recog) return true;
  const now = Date.now();
  state.restarts = state.restarts.filter(t => now - t < 15000);
  state.restarts.push(now);
  let r;
  try { r = new SR(); } catch { return false; }
  r.lang = S.language;
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 1;
  // hint the names it should listen for (newer Chrome): fewer misspelled names
  try {
    const P = window.SpeechRecognitionPhrase;
    const names = [...activeNames(), ...transcript.lines.filter(l => l.from).map(l => l.from)].filter((n, i, a) => n && a.indexOf(n) === i).slice(0, 20);
    if (P && 'phrases' in r && names.length) r.phrases = names.map(n => new P(n, 5));
  } catch { /* not supported: it still works without hints */ }
  r.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) onFinal(res[0].transcript, res[0].confidence);
      else interim += res[0].transcript;
    }
    onInterim(interim);
  };
  r.onerror = (e) => handleSpeechError(e.error);
  r.onend = () => {
    if (state.recog === r) state.recog = null;
    if (state.recogWanted && !document.hidden) {
      const fast = state.restarts.length < 8;
      setTimeout(() => { if (state.recogWanted && !state.recog) startRecognition(); }, fast ? 250 : 2000);
    }
  };
  try { r.start(); } catch { /* already started */ }
  state.recog = r;
  return true;
}

function stopRecognition() {
  state.recogWanted = false;
  const r = state.recog;
  state.recog = null;
  if (r) { try { r.onend = null; r.abort(); } catch { /* ignore */ } }
  transcript.setInterim('');
  $('interim').textContent = '';
  $('f2fInterim').textContent = '';
}

function handleSpeechError(code) {
  if (code === 'audio-capture' && state.audio) {
    // Some phones can't give the microphone to captions and sound alerts at once.
    state.micShared = false;
    stopAudio();
    notice('This phone can\'t run captions and sound alerts at the same time. Captions are on. To get sound alerts instead, turn captions off in Settings.', { sticky: true });
    setStatus();
    return;
  }
  const m = speechErrorMessage(code);
  if (!m) return;
  if (m.fatal) {
    state.recogWanted = false;
    notice(m.text, { sticky: true, action: 'Try again', onAction: () => { stopListening(); startListening(); } });
    if (!state.audio) stopListening();
    setStatus();
  } else {
    notice(m.text);
  }
}

// ---------- microphone + sound model ----------
async function getMic() {
  return navigator.mediaDevices.getUserMedia({
    // automatic gain would even out loud and quiet voices, so it's off when the app needs to tell them apart
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: !(S.voiceFeel || S.voiceTone || S.voices || state.lipMode),
      // the Sightline glasses give 2 or 4 microphones (left and right arm), which tell where a sound came from
      channelCount: S.direction ? { ideal: 4 } : 1 },
  });
}

async function startAudio(stream) {
  if (state.audio) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* ignore */ } }
  const src = ctx.createMediaStreamSource(stream);
  const track = stream.getAudioTracks()[0];
  const chans = Math.max(1, Math.min(4, (track && track.getSettings && track.getSettings().channelCount) || 1));
  const proc = ctx.createScriptProcessor(2048, chans, 1);
  proc.channelCountMode = 'explicit';
  proc.channelInterpretation = 'discrete';
  state.micChannels = chans;
  renderDirectionNote();
  const rate = ctx.sampleRate;
  proc.onaudioprocess = (ev) => {
    const channels = [];
    for (let c = 0; c < ev.inputBuffer.numberOfChannels; c++) channels.push(ev.inputBuffer.getChannelData(c));
    audioBlock(channels, rate);
  };
  src.connect(proc);
  proc.connect(ctx.destination); // the processor only runs when connected; it outputs silence
  state.audio = { ctx, src, proc, stream };
  loadClassifier();
}

// One block of sound (~40 ms) from the microphone: every channel, if there are several.
const audioWin = { win: null, filled: 0, since: 0 };
function audioBlock(channels, rate) {
    const input = channels[0];
    if (!audioWin.win || audioWin.rate !== rate) { audioWin.win = new Float32Array(Math.round(rate * 0.975)); audioWin.filled = 0; audioWin.since = 0; audioWin.rate = rate; }
    const win = audioWin.win;
    if (S.soundAlerts && !(Date.now() < (state.selfSoundUntil || 0))) { const kb = knocks.push(input, rate); if (kb) knockHeard(kb); }
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / input.length);
    $('meterFill').style.width = Math.min(100, Math.round(Math.sqrt(rms) * 220)) + '%';
    document.documentElement.style.setProperty('--lvl', Math.min(1, Math.sqrt(rms) * 2.2).toFixed(2));
    state.lineLevel = Math.max((state.lineLevel || 0) * 0.995, rms);
    levelRing.push(rms); if (levelRing.length > 48) levelRing.shift();
    if (state.asrOn) {
      asr.push(input, rate);
      if (asr.talking !== state.asrTalking) { state.asrTalking = asr.talking; if (asr.talking) heardWords(); renderPrivateInterim(); }
    }
    if (state.music) musicBlock(input, rate); else feelVoice(rms, input, rate);
    if (S.voices && !state.speaking) voicePrint.push(input, rate, rms, voice.floor);
    // where it came from: only for clear sounds, louder than the room
    if (S.direction && channels.length >= 2 && rms > Math.max(voice.floor * 3, 0.01)) {
      const d = soundDirection(channels, rate, { spacing: 0.14 });
      if (d) {
        if (S.swapSides) d.angle = -d.angle;
        dirLine.push(d); dirRecent.push(d); state.dirAt = Date.now();
        if (!state.dirSeen) { state.dirSeen = true; renderDirectionNote(); }
      }
    }
    let filled = audioWin.filled;
    if (input.length >= win.length) { win.set(input.subarray(input.length - win.length)); filled = win.length; }
    else { win.copyWithin(0, input.length); win.set(input, win.length - input.length); filled = Math.min(win.length, filled + input.length); }
    audioWin.filled = filled;
    audioWin.since += input.length;
    if (filled === win.length && audioWin.since >= rate * 0.5) {
      audioWin.since = 0;
      const w = win.slice();
      // beeping alarms: a check of its own, so smoke alarms are caught even if the sound AI misses them or can't load
      const self = Date.now() < (state.selfSoundUntil || 0); // our own loud alarm is playing: don't alert on it
      const beep = S.soundAlerts && !self && beeps.push(w, rate);
      if (self) { /* skip sound alerts while the phone's own alarm plays */ }
      else if (state.classifier) classify(w, rate, beep);
      else if (beep && alarmWanted() && alerter.fire('alarm')) raiseAlert('alarm');
    }
    if (!state.classifier && S.soundAlerts && state.classifierState === 'failed' && !(Date.now() < (state.selfSoundUntil || 0)) && loud.push(rms) && alerter.fire('loud')) {
      raiseAlert('loud');
    }
}
// The direction of the last second or so (for alerts), if it's recent.
function recentDirection() { return Date.now() - (state.dirAt || 0) < 2500 ? dirRecent.peek() : null; }
function renderDirectionNote() {
  const n = $('directionNote');
  if (!n) return;
  if (!S.direction) { n.textContent = ''; return; }
  n.textContent = state.micChannels >= 2
    ? `Using ${state.micChannels} microphones. Alerts and voices show which side they came from${state.micChannels >= 4 ? ', and front or behind' : ''}.`
    : 'Needs Sightline glasses or another microphone with a left and right side (plugged in by USB-C or Bluetooth). This phone gives one microphone, so no direction yet.';
}

function stopAudio() {
  const a = state.audio;
  state.audio = null;
  if (!a) return;
  try { a.proc.disconnect(); a.src.disconnect(); } catch { /* ignore */ }
  a.stream.getTracks().forEach(t => t.stop());
  a.ctx.close().catch(() => {});
  $('meterFill').style.width = '0';
  document.documentElement.style.setProperty('--lvl', '0');
  alerter.reset();
  tagger.reset();
  beeps.reset();
  knocks.reset();
}

function alarmWanted() { return S.soundAlerts && (state.night ? NIGHT_SOUNDS.includes('alarm') : S.alertTypes.alarm !== false); }
function classify(samples, rate, beep = false) {
  let results;
  try { results = state.classifier.classify(samples, rate); } catch { return; }
  // all 521 scores: alerts and tags use the named ones, a trained model uses the whole set
  const best = new Map();
  const vec = new Float32Array(YAMNET_CLASSES);
  for (const r of results || []) {
    for (const c of (r.classifications && r.classifications[0] && r.classifications[0].categories) || []) {
      if (!best.has(c.categoryName) || best.get(c.categoryName) < c.score) best.set(c.categoryName, c.score);
      if (c.index >= 0 && c.index < YAMNET_CLASSES && c.score > vec[c.index]) vec[c.index] = c.score;
    }
  }
  handleCategories([...best].map(([categoryName, score]) => ({ categoryName, score })), vec, beep);
}

// "Feel how people talk": a tap as each word starts, soft or strong by loudness.
// Only while someone is actually talking (the sound model hears speech, or captions are getting words),
// so music and noise don't buzz you, and never on top of an alert's buzz.
function voiceTalking(now) {
  return now - state.voiceAt < 1500;
}
// Lip-reading mode always buzzes with the voice; otherwise the Settings choice decides.
function feelStyle() { return state.lipMode ? 'voice' : S.voiceFeel ? S.feelStyle : ''; }


// A model trained in the training lab (lab.html) on this phone, if one is switched on there.
// It sorts each half second of sound into the types you taught it (Talking, TV, dishes, traffic...),
// using the AI sound model's 521 scores, and the buzz only runs while the type is Talking.
// The product's own training (voice-model.json on the site, sent from the lab with "Transfer training to
// product site") is used on every phone. Training switched on in the lab on this phone takes its place here.
function validModel(m) {
  if (!m || ![2, 3].includes(m.version) || !Array.isArray(m.classes) || !Array.isArray(m.W)) return null;
  if (!m.roles) m.roles = Object.fromEntries(m.classes.map(c => [c, roleOf(c)])); // version 2: talking only
  return m;
}
const trainedEvents = new TrainedEvents();
// Train my home (Settings): the user's own training, used next to the team's
let homeModel = null;
const homeEvents = new TrainedEvents();
function loadHomeModel() { const m = validModel(loadJSON(HOME_KEY)); homeModel = m && m.enabled !== false ? m : null; homeEvents.reset(); }
// e.g. " Also trained: 2 alerts, 1 caption tag, 3 noises it leaves alone."
function trainedSummary() {
  const r = Object.values(voiceModel.roles || {});
  const n = role => r.filter(x => x.role === role).length;
  const parts = [];
  if (n('alert')) parts.push(`${n('alert')} alert${n('alert') > 1 ? 's' : ''}`);
  if (n('tag')) parts.push(`${n('tag')} caption tag${n('tag') > 1 ? 's' : ''}`);
  if (n('ignore')) parts.push(`${n('ignore')} nois${n('ignore') > 1 ? 'es' : 'e'} it leaves alone`);
  return parts.length ? ` Also trained: ${parts.join(', ')}.` : '';
}
let localModel = validModel(loadJSON(VOICE_MODEL_KEY));
let productModel = null;
let voiceModel = null, voiceModelSource = '';
let voiceGate = new SpeechGate();
function pickVoiceModel() {
  const next = localModel || productModel;
  if (next === voiceModel) return;
  voiceModel = next;
  voiceModelSource = localModel ? 'yours' : productModel ? 'product' : '';
  voiceGate = new SpeechGate(voiceModel || {});
  state.mlTalk = false;
  trainedEvents.reset();
  if (voiceModel && state.audio) loadClassifier();
}
pickVoiceModel();
window.addEventListener('storage', (e) => {
  if (e.key === VOICE_MODEL_KEY) { localModel = validModel(loadJSON(VOICE_MODEL_KEY)); pickVoiceModel(); }
});
async function loadProductModel() {
  try {
    const res = await fetch('voice-model.json', { cache: 'no-cache' });
    productModel = res.ok ? validModel(parseModelFile(await res.text())) : null;
  } catch { /* offline: keep what we had */ }
  pickVoiceModel();
}

// Every half second, with the sound model's scores: is this Talking, or another type?
function classifyType(vec) {
  if (!voiceModel || !vec) return null;
  const probs = soundTypeProbs(voiceModel, vec);
  const ti = voiceModel.classes.indexOf(TALKING);
  let top = 0;
  for (let c = 1; c < probs.length; c++) if (probs[c] > probs[top]) top = c;
  state.mlTop = probs[top] >= 0.5 ? voiceModel.classes[top] : '';
  state.mlTalk = voiceGate.push(ti >= 0 && probs[ti] >= voiceModel.threshold);
  if (state.mlTalk) state.voiceAt = Date.now();
  return probs;
}

function feelVoice(rms, samples, rate) {
  const now = Date.now();
  const style = feelStyle();
  if (voiceModel && style === 'voice' && samples) return feelVoiceTrained(rms, samples, rate, now);
  const talking = voiceTalking(now) && !state.speaking;
  const tap = voice.push(rms, talking);
  if (state.voiceView) vvFeed(rms, samples, rate, tap, talking);
  const free = now > state.alertBuzzUntil; // alerts' own buzz always wins
  if (tap) {
    if (style === 'taps' && free) buzz(tap.ms);
    const dot = $('voiceDot');
    dot.className = 'voice-dot ' + tap.level;
    clearTimeout(state.dotTimer);
    state.dotTimer = setTimeout(() => { dot.className = 'voice-dot'; }, 120);
  }
  if (style !== 'voice' || !samples) return;
  // Buzz while their voice hums: you feel each syllable, its length, stress and the pauses between words.
  const v = talking && rms > Math.max(voice.floor * 2, 0.008) ? voicing(samples, rate) : null;
  const ratio = rms / voice.base;
  if (v && v.voiced) {
    if (free) buzz(voiceBuzz(ratio, Math.round(samples.length / rate * 1000)));
    state.buzzing = true;
    showLipVoice(ratio >= 1.9 ? 'loud' : 'on');
  } else if (state.buzzing) {
    state.buzzing = false;
    if (canVibrate && free) navigator.vibrate(0);
    showLipVoice('');
  }
}

// With a trained model: the model decides WHEN it's conversation (every half second),
// the voice itself decides the rhythm (each syllable, ~40 ms at a time).
function feelVoiceTrained(rms, samples, rate, now) {
  const talk = state.mlTalk && !state.speaking;
  const tap = voice.push(rms, talk);
  if (state.voiceView) vvFeed(rms, samples, rate, tap, talk);
  const free = now > state.alertBuzzUntil;
  const ratio = rms / voice.base;
  const v = talk && rms > Math.max(voice.floor * 2, 0.008) ? voicing(samples, rate) : null;
  if (v && v.clarity >= voiceModel.voicedMin) {
    if (free) buzz(voiceBuzz(ratio >= voiceModel.loudRatio ? 9 : Math.min(ratio, 1.8), Math.round(samples.length / rate * 1000)));
    state.buzzing = true;
    showLipVoice(ratio >= voiceModel.loudRatio ? 'loud' : 'on');
  } else {
    if (state.buzzing) {
      state.buzzing = false;
      if (canVibrate && free) navigator.vibrate(0);
    }
    showLipVoice('', talk ? '' : state.mlTop);
  }
}

// What the sound AI heard in the last few seconds, to tell knocking from words, music and footsteps.
const aiRecent = [];
function recentAI(ms = 3000) {
  const t = Date.now(), out = { knock: 0, speech: 0, music: 0 };
  for (const r of aiRecent) if (t - r.at <= ms) for (const k of Object.keys(out)) out[k] = Math.max(out[k], r[k]);
  return out;
}
const MUSIC_LABELS = ['music', 'musical instrument', 'singing', 'song'];
function knockHeard(burst) {
  const ai = state.classifier ? recentAI() : {};
  if (!isKnocking(burst, ai)) return;
  state.knockAt = Date.now();
  const on = state.night ? NIGHT_SOUNDS.includes('doorbell') : S.alertTypes.doorbell !== false;
  if (on && alerter.fire('doorbell')) raiseAlert('doorbell');
}
// The team's trained layer (not your own training) sometimes calls random noise "Doorbell or knock".
// Only believe it when the sound AI also hears something door-like, or the knock check just heard knocking.
function doorEvidence() { return Date.now() - (state.knockAt || 0) < 4000 || recentAI(2500).knock >= 0.1; }
function handleCategories(categories, vec, beep = false) {
  aiRecent.push({ at: Date.now(), knock: knockScore(categories), speech: speechScore(categories), music: Math.max(0, ...categories.filter(c => MUSIC_LABELS.includes(String(c.categoryName).toLowerCase())).map(c => c.score)) });
  if (aiRecent.length > 8) aiRecent.shift();
  const probs = classifyType(vec);
  const hp = homeModel && vec ? soundTypeProbs(homeModel, vec) : null;
  const home = hp ? homeEvents.push(homeModel, hp) : { alerts: [], tags: [] };
  if (speechScore(categories) >= 0.3) state.voiceAt = Date.now();
  ambientUpdate(categories);
  const captionsOn = S.captions && state.recogWanted;
  // The training (lab) adds your own sounds as alerts and tags, and knows your everyday noise:
  // when it's sure a sound is noise it was taught to leave alone, only urgent alerts (alarm, siren,
  // glass) still come from the built-in rules. Urgent sounds are never held back.
  const trained = probs ? trainedEvents.push(voiceModel, probs) : { alerts: [], tags: [] };
  if (voiceModelSource === 'product' && trained.alerts.includes('doorbell') && !doorEvidence()) trained.alerts = trained.alerts.filter(t => t !== 'doorbell');
  const noise = (probs ? isIgnoredNoise(voiceModel, probs) : false) || (hp ? isIgnoredNoise(homeModel, hp) : false);
  for (const t of home.alerts) if (!trained.alerts.includes(t)) trained.alerts.push(t);
  for (const t of home.tags) if (!trained.tags.includes(t)) trained.tags.push(t);
  if (S.soundAlerts) {
    const enabled = { ...S.alertTypes };
    if (state.night) for (const k of Object.keys(enabled)) enabled[k] = NIGHT_SOUNDS.includes(k);
    if (captionsOn) enabled.speech = false; // "someone is talking" only matters while captions are off
    if (noise) for (const k of Object.keys(enabled)) if (SOUND_TYPES[k] && SOUND_TYPES[k].level !== 'urgent') enabled[k] = false;
    const fired = alerter.push(categories, enabled).map(f => f.type);
    for (const t of trained.alerts) if (enabled[t] !== false && S.alertTypes[t] && !fired.includes(t) && alerter.fire(t)) fired.push(t);
    if (beep && enabled.alarm && !fired.includes('alarm') && !clinkNotAlarm(categories) && alerter.fire('alarm')) fired.unshift('alarm');
    for (const t of fired) raiseAlert(t);
  }
  if (S.soundTags) {
    const tags = noise ? [] : tagger.push(categories);
    if (noise) tagger.push([]);
    for (const t of trained.tags) if (!tags.includes(t)) tags.push(t);
    for (const t of tags) addTag(t, false);
  }
  if (captionsOn && unclear.push(speechScore(categories))) {
    $('unclear').hidden = false;
    scrollDown(false);
  }
}

async function loadClassifier() {
  if (state.classifier || state.classifierState === 'loading') return;
  if (!S.soundAlerts && !S.soundTags && !S.voiceFeel && !S.voiceTone && !voiceModel && !homeModel && !state.lipMode && !state.homeTraining) return;
  state.classifierState = 'loading';
  renderWatch();
  try {
    const mp = await import(`${MP_BASE}/audio_bundle.mjs`);
    const files = await mp.FilesetResolver.forAudioTasks(`${MP_BASE}/wasm`);
    state.classifier = await mp.AudioClassifier.createFromOptions(files, {
      baseOptions: { modelAssetPath: YAMNET_URL },
      maxResults: -1, // all 521 scores, for a model trained in the lab
      scoreThreshold: 0,
    });
    state.classifierState = 'ready';
  } catch (err) {
    console.warn('Sightline: sound model unavailable', err);
    state.classifierState = 'failed';
    notice('Sound alerts couldn\'t download. For now you\'ll only get alerts for loud noises. Sightline tries again next time you\'re online.');
  }
  renderWatch();
}

// ---------- start / stop ----------
async function startListening() {
  if (state.listening) return;
  if (S.loudAlarm) loudAlarmCtx(); // unlock the loud alarm's sound while we still have the tap (iPhones need this)
  if (state.demo) stopDemo(false);
  if (!window.isSecureContext) {
    notice('The microphone only works on a secure (https) page. Open Sightline from its https:// address.', { sticky: true });
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    notice('This browser can\'t use the microphone. Try Chrome on Android or Safari on iPhone.', { sticky: true });
    return;
  }
  if (!S.captions && !S.soundAlerts) {
    notice('Captions and sound alerts are both off. Turn one on in Settings.', { action: 'Open Settings', onAction: openSettings });
    return;
  }
  let stream;
  try { stream = await getMic(); }
  catch (err) {
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') {
      notice('The microphone is blocked for this site. Allow it (the icon next to the web address), then tap Start.', { sticky: true });
    } else if (n === 'NotFoundError') {
      notice('No microphone found. Plug one in or use a phone, then tap Start.', { sticky: true });
    } else {
      notice('The microphone is busy. Close other apps that use it, then tap Start.', { sticky: true });
    }
    return;
  }
  state.listening = true;
  state.sessionStart = Date.now();
  state.micShared = true;
  notice(null);
  heardWords();

  if (S.captions && !state.night && usePrivate()) {
    startPrivate();
  } else if (S.captions && SR && !state.night) {
    state.recogWanted = true;
    startRecognition();
  }
  if (state.asrOn || S.soundAlerts || S.soundTags || S.voiceFeel || S.voiceTone || S.voices || state.lipMode || state.night || state.voiceView) await startAudio(stream);
  else stream.getTracks().forEach(t => t.stop());
  keepAwake();
  setStatus();
}

function stopListening() {
  const was = state.listening;
  state.listening = false;
  ambient.reset(); showAmbient(null, 0);
  stopRecognition();
  stopPrivate();
  stopAudio();
  releaseAwake();
  $('unclear').hidden = true;
  if (was) saveSession();
  setStatus();
}

async function keepAwake() {
  if (!S.keepAwake || !('wakeLock' in navigator) || state.wakeLock) return;
  try {
    state.wakeLock = await navigator.wakeLock.request('screen');
    state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
  } catch { /* not allowed right now */ }
}
function releaseAwake() { if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; } }

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state.listening) away.leave(Date.now()); return; }
  cameBack();
  if (!state.listening) return;
  keepAwake();
  if (state.recogWanted && !state.recog) startRecognition();
  if (state.audio && state.audio.ctx.state === 'suspended') state.audio.ctx.resume().catch(() => {});
});
// ---------- alerts on the watch ----------
// A phone notification for each alert: a watch connected to the phone shows it and buzzes.
async function notifyWatch(title, body, level, vibrate, type) {
  if (!(S.notify || state.night) || !('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag: 'echolens-' + type, renotify: true, requireInteraction: level === 'urgent', vibrate, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { at: Date.now() } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
    state.notified = (state.notified || 0) + 1;
  } catch { /* some browsers only allow notifications from an installed app */ }
}
async function askNotify() {
  if (!('Notification' in window)) { $('notifyNote').textContent = 'This browser can\'t show notifications. On iPhone, add Sightline to the Home Screen first (Share → Add to Home Screen).'; return false; }
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') { $('notifyNote').textContent = 'Notifications are blocked for this site. Allow them in the browser\'s site settings.'; return false; }
  return (await Notification.requestPermission()) === 'granted';
}

// ---------- feel the music ----------
// The phone taps with the beat of the music it hears, and a circle pulses with it.
let musicDet = null, musicStartedMic = false, musicSamples = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function musicBlock(input, rate) {
  // time comes from the sound itself (samples heard so far), so blocks that arrive in bursts don't change the tempo
  musicSamples += input.length;
  const s = musicDet && musicDet.push(input, rate, musicSamples / rate * 1000);
  if (!s) return;
  if (Date.now() > state.alertBuzzUntil) buzz(Math.round(30 + 60 * s)); // alerts' own buzz always wins
  const p = $('musicPulse');
  p.style.transition = 'none';
  p.style.opacity = String(0.6 + 0.4 * s);
  if (!calm.matches) p.style.transform = `scale(${(1 + 0.35 * s).toFixed(2)})`;
  requestAnimationFrame(() => requestAnimationFrame(() => { p.style.transition = 'transform .28s ease-out, opacity .28s ease-out'; p.style.transform = 'scale(1)'; p.style.opacity = '0.5'; }));
  const bpm = musicDet.bpm;
  if (bpm >= 40 && bpm <= 220) $('musicBpm').textContent = `${bpm} beats a minute`;
}
async function startMusic() {
  close($('settings'));
  musicDet = new BeatDetector(); musicSamples = 0;
  $('musicBpm').textContent = 'Listening for a beat…';
  $('musicLyrics').textContent = '';
  $('musicNote').textContent = canVibrate ? '' : 'This browser can\'t vibrate (iPhones don\'t allow it), so only the circle shows the beat.';
  open($('music'));
  state.music = true;
  musicStartedMic = false;
  if (!state.listening) { musicStartedMic = true; await startListening(); }
  else if (!state.audio && state.micShared) await getMic().then(startAudio).catch(() => {});
  keepAwake();
}
function musicEnded() {
  if (!state.music) return;
  state.music = false;
  if (canVibrate) navigator.vibrate(0);
  if (musicStartedMic) stopListening();
}
$('musicFromSettings').addEventListener('click', startMusic);
$('musicStop').addEventListener('click', () => close($('music')));
$('music').addEventListener('close', musicEnded);

// ---------- Ambient sound: background music or other voices, along the top of the captions ----------
const ambient = new AmbientMeter();
const AMB_ART = {
  note: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
  bubble: '<svg viewBox="0 0 24 24"><path d="M4 5h11a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H9l-4 3v-3H4a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"/></svg>',
};
function ambientUpdate(categories) {
  const r = ambient.push(categories);
  if (S.ambient) showAmbient(r.kind, r.level);
}
function showAmbient(kind, level) {
  const box = $('ambient');
  const urgent = !$('alert').hidden && $('alert').classList.contains('urgent');
  const on = S.ambient && kind && !urgent && (state.listening || state.demo);
  if (!on) { if (!box.hidden) { box.hidden = true; delete box.dataset.kind; } return; }
  const t = AMBIENT_TYPES[kind];
  if (box.dataset.kind !== kind) {
    box.dataset.kind = kind;
    const art = $('ambArt'); art.textContent = '';
    for (let i = 0; i < 7; i++) {
      const s = el('span', 'amb-i amb-' + t.icon);
      s.innerHTML = AMB_ART[t.icon] || AMB_ART.note;
      s.style.setProperty('--i', i);
      art.append(s);
    }
    $('ambLabel').textContent = t.label;
  }
  box.hidden = false;
  box.style.setProperty('--amb', level.toFixed(2));
  const now = Date.now();
  const affecting = ambientAffecting(level, { talking: now - (state.voiceAt || 0) < 3000, unsure: now - (state.unsureAt || 0) < 10000 });
  $('ambWarn').hidden = !affecting;
  $('ambWarn').textContent = affecting ? t.warn : '';
  box.classList.toggle('loud', affecting);
}

// ---------- Voice view: talking turned into colors, shapes and taps ----------
// Color = who is talking, height = how high the voice is, thickness = how loud, glow = the voice
// humming (vowels, m, n...), a dot on top = each tap the phone buzzes, and a line that rises at the
// end of a phrase = probably a question. The words below take the speaker's color and grow when loud.
const VV_COLORS = { A: '#8fc8ff', B: '#ffab3d', C: '#c9a6ff', D: '#7ee0b0' };
const VV_NONE = '#f5c518', VV_SPAN = 6000;
const VV_LABELS = uiLang() === 'es' ? ['toques que sientes', 'voz más aguda', 'voz más grave'] : ['taps you feel', 'higher voice', 'lower voice'];
const vv = { pts: [], raf: 0, feel: true, words: '', phrase: [], marks: [], lvl: 0, hum: false, who: '' };
function vvColor(id) { return VV_COLORS[id] || VV_NONE; }
function vvLastLine() { return [...transcript.lines].reverse().find(l => !l.tag && !l.you && l.text); }
function vvWhoNow() { const l = vvLastLine(); return (l && l.voice) || ''; }
function vvPoint(p) {
  const now = p.t;
  vv.pts.push(p);
  while (vv.pts.length && now - vv.pts[0].t > VV_SPAN + 500) vv.pts.shift();
  // a phrase: voiced points close together. When it ends, mark whether it went up (a question?)
  if (p.hz) vv.phrase.push({ t: p.t, hz: p.hz, who: p.who });
  else if (vv.phrase.length && now - vv.phrase[vv.phrase.length - 1].t > 350) {
    const sh = pitchShape(vv.phrase);
    if (sh && sh.shape === 'rising') { const e = vv.phrase[vv.phrase.length - 1]; vv.marks.push({ t: e.t, hz: e.hz, who: e.who, kind: '?' }); }
    vv.phrase = [];
  }
  if (p.tap) { const o = $('vvOrb'); o.classList.remove('tap'); void o.offsetWidth; o.classList.add('tap'); }
}
function vvFeed(rms, samples, rate, tap, talking) {
  const loud = talking && rms > Math.max(voice.floor * 2, 0.008);
  const v = loud && samples ? voicing(samples, rate) : null;
  const lvl = talking ? Math.min(1, rms / Math.max(voice.base * 2.2, 0.02)) : 0;
  vvPoint({ t: performance.now(), lvl, hz: v && v.voiced ? v.pitch : 0, tap: tap ? tap.level : '', who: vvWhoNow() });
  // feel it too: a tap per syllable, unless "Feel how people talk" is already buzzing
  if (tap && vv.feel && S.vibrate && !feelStyle() && Date.now() > state.alertBuzzUntil) buzz(tap.ms);
}
function vvWordsShow() {
  const l = vvLastLine();
  const text = (transcript.interim || (l && l.text) || '').trim();
  const who = transcript.interim ? vvWhoNow() : (l && l.voice) || '';
  const key = who + '|' + text;
  if (key === vv.words) return;
  vv.words = key;
  const box = $('vvWords');
  box.textContent = '';
  if (!text) return;
  box.style.setProperty('--vv-c', vvColor(who));
  if (who) box.append(el('span', 'vv-name', voiceLabel(who)));
  const words = text.split(/\s+/).slice(-12);
  const L = levelRing.length;
  words.forEach((w, i) => {
    const lv = L ? levelRing[Math.floor(i * L / words.length)] : 0.05;
    const s = el('span', 'vv-word', w);
    s.style.fontSize = Math.round(clamp(18 + Math.sqrt(lv) * 60, 18, 44)) + 'px';
    s.style.animationDelay = (i * 60) + 'ms';
    box.append(s);
  });
  const tone = l && !transcript.interim ? l.tone : '';
  const mood = l && !transcript.interim && S.moods ? l.mood : '';
  const asks = /\?\s*$/.test(text);
  for (const [on, cls, label] of [[asks, 'ask', '↗ asking'], [tone === 'loud', 'loud', 'LOUD'], [tone === 'quiet', 'quiet', 'quiet'], [!!mood, 'mood', mood && MOODS[mood] ? MOODS[mood].join(' ') : '']]) {
    if (on) box.append(el('span', 'vv-chip ' + cls, label));
  }
  $('vvFace').textContent = mood && MOODS[mood] ? MOODS[mood][0] : '';
  $('vvWho').textContent = who ? `${voiceLabel(who)} is talking` : 'Someone is talking';
}
function vvDraw() {
  if (!state.voiceView) return;
  vv.raf = requestAnimationFrame(vvDraw);
  const c = $('vvCanvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const now = performance.now(), pts = vv.pts;
  const lane = 30, top = lane + 16, bot = h - 18;
  const X = t => w - 8 - (now - t) / VV_SPAN * (w - 16);
  const Y = hz => bot - Math.log2(clamp(hz, 75, 400) / 75) / Math.log2(400 / 75) * (bot - top);
  // guides
  g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1;
  for (const hz of [100, 180, 300]) { g.beginPath(); g.moveTo(0, Y(hz)); g.lineTo(w, Y(hz)); g.stroke(); }
  g.beginPath(); g.setLineDash([2, 5]); g.moveTo(0, lane); g.lineTo(w, lane); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '600 12px system-ui, sans-serif';
  g.fillText(VV_LABELS[0], 8, 12);
  g.fillText(VV_LABELS[1], 8, top + 12);
  g.fillText(VV_LABELS[2], 8, bot - 6);
  // the voice: a glowing ribbon while it hums, sparks for hissy sounds (s, sh, t)
  g.lineCap = 'round'; g.lineJoin = 'round';
  let smooth = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const x = X(b.t); if (x < -20) continue;
    const fade = clamp(1 - (now - b.t) / VV_SPAN, 0, 1);
    const col = vvColor(b.who);
    if (a.hz && b.hz && b.t - a.t < 250) {
      smooth = smooth ? smooth * 0.6 + b.hz * 0.4 : b.hz;
      g.globalAlpha = 0.25 + 0.75 * fade;
      g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 8 + b.lvl * 16;
      g.lineWidth = 3 + b.lvl * 22;
      g.beginPath(); g.moveTo(X(a.t), Y(a.sm || a.hz)); g.lineTo(x, Y(smooth)); g.stroke();
      b.sm = smooth;
    } else {
      smooth = 0;
      if (b.lvl > 0.12 && !b.hz) {
        g.shadowBlur = 0; g.globalAlpha = 0.5 * fade; g.fillStyle = col;
        for (let k = 0; k < 2; k++) { g.beginPath(); g.arc(x + (k * 3), bot - 8 - ((i * 7 + k * 11) % 22), 1.2 + b.lvl * 2.5, 0, 6.3); g.fill(); }
      }
    }
  }
  g.shadowBlur = 0;
  // taps: one dot per buzz, bigger for louder
  for (const p of pts) {
    if (!p.tap) continue;
    const x = X(p.t), age = now - p.t, col = vvColor(p.who);
    const r = p.tap === 'loud' ? 10 : p.tap === 'quiet' ? 4.5 : 7;
    g.globalAlpha = 0.35 + 0.65 * clamp(1 - age / VV_SPAN, 0, 1);
    g.fillStyle = col; g.beginPath(); g.arc(x, lane / 2 + 2, r, 0, 6.3); g.fill();
    if (age < 500) { g.globalAlpha = 1 - age / 500; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(x, lane / 2 + 2, r + age / 25, 0, 6.3); g.stroke(); }
  }
  // questions: the voice went up at the end
  vv.marks = vv.marks.filter(m => now - m.t < VV_SPAN);
  for (const m of vv.marks) {
    const x = X(m.t), y = Y(m.hz) - 26;
    g.globalAlpha = 1; g.fillStyle = vvColor(m.who);
    g.beginPath(); g.arc(x, y, 13, 0, 6.3); g.fill();
    g.fillStyle = '#000'; g.font = '800 17px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', x, y + 1); g.textAlign = 'start'; g.textBaseline = 'alphabetic';
  }
  g.globalAlpha = 1;
  // the orb: color of who's talking, grows with loudness, glows while the voice hums
  const last = pts[pts.length - 1];
  const live = last && now - last.t < 300 ? last : null;
  vv.lvl = vv.lvl * 0.8 + (live ? live.lvl : 0) * 0.2;
  const o = $('vvOrb');
  o.style.setProperty('--vv-c', vvColor(live ? live.who : vvWhoNow()));
  o.style.setProperty('--vv-s', (0.75 + vv.lvl * 0.7).toFixed(3));
  o.classList.toggle('hum', !!(live && live.hz));
  if (now - (vv.wordsAt || 0) > 200) { vv.wordsAt = now; vvWordsShow(); }
}
async function openVoiceView() {
  vv.pts = []; vv.marks = []; vv.phrase = []; vv.words = '';
  $('vvWords').textContent = ''; $('vvFace').textContent = '';
  $('vvWho').textContent = state.demo ? 'Demo: two made-up voices' : 'Waiting for someone to talk…';
  state.voiceView = true;
  open($('voiceView'));
  cancelAnimationFrame(vv.raf); vvDraw();
  vv.started = !state.demo && !state.listening;
  if (vv.started) await startListening();
  else if (!state.demo && !state.audio) getMic().then(startAudio).catch(() => {});
}
function closeVoiceView() { close($('voiceView')); }
$('voiceView').addEventListener('close', () => {
  state.voiceView = false; cancelAnimationFrame(vv.raf); clearInterval(state.demoVoice);
  if (vv.started && state.listening) stopListening(); // it was only on for Voice view
  vv.started = false;
});
$('voiceViewBtn').addEventListener('click', openVoiceView);
$('vvClose').addEventListener('click', closeVoiceView);
$('vvFeel').addEventListener('click', () => {
  vv.feel = !vv.feel;
  $('vvFeel').setAttribute('aria-pressed', String(vv.feel));
  $('vvFeel').textContent = vv.feel ? 'Feel it: on' : 'Feel it: off';
  if (!vv.feel && canVibrate) navigator.vibrate(0);
});
// the demo's made-up voices: a question that rises at the end, then a loud happy answer
function demoVoices() {
  const SYL = [
    ['B', 150, 145, 180, .5], ['B', 160, 150, 160, .5], ['B', 140, 150, 140, .45], ['B', 155, 160, 200, .5], ['B', 165, 180, 180, .55], ['B', 200, 260, 320, .6], ['', 0, 0, 450, 0],
    ['A', 230, 290, 260, .95], ['', 0, 0, 120, 0], ['A', 240, 220, 150, .8], ['A', 210, 200, 170, .75], ['A', 230, 210, 160, .8], ['A', 200, 180, 260, .7], ['', 0, 0, 500, 0],
  ];
  let i = 0, t0 = performance.now(), steps = [];
  let at = 0;
  for (const [who, h1, h2, ms, lvl] of SYL) { steps.push({ who, h1, h2, ms, lvl, at }); at += ms + (who ? 70 : 0); }
  const total = at;
  clearInterval(state.demoVoice);
  state.demoVoice = setInterval(() => {
    const now = performance.now(), e = (now - t0) % total;
    const s = steps.find(x => e >= x.at && e < x.at + x.ms + (x.who ? 70 : 0)) || steps[steps.length - 1];
    const k = (e - s.at) / s.ms;
    const voiced = s.who && k <= 1;
    const tap = voiced && k < 0.25 && (!vv.lastSyl || vv.lastSyl !== s) ? (s.lvl > .9 ? 'loud' : s.lvl < .4 ? 'quiet' : 'normal') : '';
    if (tap) { vv.lastSyl = s; if (vv.feel && S.vibrate) buzz(VOICE_TAP_MS[tap] || 40); }
    vvPoint({ t: now, lvl: voiced ? s.lvl * (0.75 + 0.25 * Math.sin(k * Math.PI)) : 0, hz: voiced ? s.h1 + (s.h2 - s.h1) * k : 0, tap, who: s.who || (steps.find(x => x.who && x.at > s.at) || {}).who || '' });
    i++;
  }, 40);
}

// ---------- night guard ----------
// Night guard only works while the phone stays on, so it warns when the phone isn't charging
// or the battery is low, and buzzes if it gets unplugged. (Chrome on Android and computers; iPhones don't say.)
let nightBattery = null;
function renderNightPower() {
  const b = nightBattery, p = $('nightPower');
  if (!b || !state.night || b.charging) { p.hidden = true; p.textContent = ''; return; }
  const pct = Math.round(b.level * 100);
  p.textContent = pct <= 20
    ? `The phone isn't charging and the battery is at ${pct}%. Plug it in, or night guard stops when it runs out.`
    : `The phone isn't charging (battery ${pct}%). Plug it in so night guard can listen all night.`;
  p.hidden = false;
}
async function watchNightPower() {
  if (!nightBattery && typeof navigator.getBattery === 'function') {
    try { nightBattery = await navigator.getBattery(); } catch { nightBattery = null; }
  }
  if (!nightBattery) return;
  nightBattery.onchargingchange = () => {
    renderNightPower();
    if (state.night && !nightBattery.charging) buzz([300, 150, 300]); // unplugged during the night
  };
  nightBattery.onlevelchange = renderNightPower;
  renderNightPower();
}
let nightTimers = [], nightStartedMic = false, nightClock = 0;
async function startNight() {
  close($('settings'));
  state.night = true;
  $('nightAlarm').hidden = true;
  $('nightIdle').hidden = false;
  watchNightPower();
  $('nightStrobe').hidden = S.strobeAlarm === 'yes';
  document.body.classList.add('night-on');
  open($('night'));
  const tick = () => { $('nightClock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); checkWake(Date.now()); };
  $('nightWake').value = S.wakeAt || '';
  armWake(Date.now());
  tick(); clearInterval(nightClock); nightClock = setInterval(tick, 15000);
  const watch = await askNotify();
  $('nightWatch').textContent = watch ? 'Alerts also go to your watch as notifications.' : '';
  if (!state.listening) { nightStartedMic = true; await startListening(); }
  else {
    nightStartedMic = false;
    if (state.recog) stopRecognition(); // captions rest for the night
    stopPrivate();
    state.recogWanted = false;
    if (!state.audio && state.micShared) await getMic().then(startAudio).catch(() => {});
  }
  if (state.audio) loadClassifier();
  keepAwake();
  $('nightMicNote').textContent = state.listening ? '' : 'The microphone isn\'t on, so night guard can\'t listen. Allow the microphone and try again.';
}
function stopNight() {
  nightAwake();
  state.night = false;
  renderNightPower();
  clearInterval(nightClock);
  document.body.classList.remove('night-on');
  close($('night'));
  if (nightStartedMic) stopListening();
  else if (state.listening && S.captions) captionsOn();
}
// An alert at night: the screen becomes the alarm, and it grows until "I'm awake".
let nightNow = null; // the alarm on screen now: { type, urgent, t0 }
function nightAlarm(type, def, dw) {
  // A smoke alarm keeps beeping, so the same alarm is heard again and again. That must not restart
  // the steps (stronger at 30 s, offer to text help at 1 min), or they would never be reached.
  // Only a more urgent sound (a smoke alarm while the wake-up alarm rings) takes over the screen.
  const urgent = def.level === 'urgent';
  if (nightNow && !$('nightAlarm').hidden && (nightNow.type === type || (nightNow.urgent && !urgent))) return;
  for (const t of nightTimers) clearTimeout(t);
  nightTimers = [];
  const t0 = Date.now();
  nightNow = { type, urgent, t0 };
  if (!def.wake) away.note({ kind: 'alert', title: def.title, level: 'urgent', at: t0 });
  $('nightIdle').hidden = true;
  $('nightAlarm').hidden = false;
  $('nightAlarmTitle').textContent = def.title;
  $('nightAlarmDetail').textContent = `${def.detail} · ${timeLabel(t0)}`;
  $('nightArrow').hidden = !dw;
  if (dw) { $('nightArrow').textContent = dw.arrow; $('nightArrow').setAttribute('aria-label', `From ${dw.text}`); $('nightAlarmDetail').textContent += ` · ${dw.text}`; }
  const help = helpMessageLink(S.helpNumber, def.title, t0);
  $('nightHelp').hidden = true;
  if (help) { $('nightHelp').href = help; $('nightHelp').textContent = `Text ${S.helpName || 'my help contact'}`; }
  $('night911').hidden = !(S.show911 && def.level === 'urgent');
  if (!$('night911').hidden) $('night911').href = emergencyTextLink(def.title, t0);
  const stage = () => {
    if ($('nightAlarm').hidden) return;
    const st = nightStage(Date.now() - t0);
    $('night').dataset.stage = st;
    if (st === 1) { buzz(def.vibrate); flashScreen('urgent'); $('nightStage').textContent = ''; }
    if (st === 2) { buzz([1200, 200, 1200, 200, 1200]); $('nightStage').textContent = 'Still going. Tap "I\'m awake".'; }
    if (st >= 2 && S.torch) blinkTorch(6);
    if (st === 3 && !def.wake) {
      $('nightHelp').hidden = !help;
      $('nightStage').textContent = help ? `Nobody has answered for a minute. Tap to text ${S.helpName || 'your help contact'}.` : 'Nobody has answered for a minute. Add a help contact in Settings so Sightline can offer to text them.';
      if (!state.nightAsked) { state.nightAsked = true; notifyWatch('Still not answered', `${def.title}: wake up and check`, 'urgent', [1500, 300, 1500], 'night-help'); }
    }
    // check again soon, and exactly when the next stage is due (30 s, then 1 min), so it gets stronger on time
    const el = Date.now() - t0, due = el < 30000 ? 30000 - el : el < 60000 ? 60000 - el : Infinity;
    nightTimers.push(setTimeout(stage, Math.min(st >= 2 ? 2500 : 5000, due + 30)));
  };
  state.nightAsked = false;
  stage();
}
// Wake-up alarm: at the time you set, night guard's alarm goes off (buzz, flash, stronger until "I'm awake").
let wakeDue = 0;
function nextWake(hhmm, now) {
  const m = /^(\d\d):(\d\d)$/.exec(hhmm || '');
  if (!m) return 0;
  const d = new Date(now); d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}
function armWake(now) {
  wakeDue = nextWake(S.wakeAt, now);
  $('nightWakeNote').textContent = wakeDue
    ? `Alarm set for ${new Date(wakeDue).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. The phone buzzes and flashes, getting stronger until you tap "I'm awake".`
    : 'At that time the phone buzzes and flashes, getting stronger until you tap "I\'m awake". Leave it empty for no alarm.';
}
const WAKE = { title: 'Time to wake up', detail: 'Your wake-up alarm', level: 'attention', vibrate: [600, 300, 600, 300, 600], wake: true };
function checkWake(now) {
  if (!state.night || !wakeDue || now < wakeDue) return false;
  wakeDue = nextWake(S.wakeAt, now + 60000); // tomorrow
  notifyWatch(WAKE.title, WAKE.detail, 'attention', WAKE.vibrate, 'wake');
  nightAlarm('wake', WAKE, null);
  return true;
}
$('nightWake').addEventListener('change', (e) => { S.wakeAt = e.target.value; save(); armWake(Date.now()); });

function nightAwake() {
  stopLoudAlarm();
  for (const t of nightTimers) clearTimeout(t);
  nightTimers = [];
  if (canVibrate) navigator.vibrate(0);
  delete $('night').dataset.stage;
  nightNow = null;
  $('nightAlarm').hidden = true;
  $('nightIdle').hidden = false;
}
$('nightBtn').addEventListener('click', startNight);
$('nightFromSettings').addEventListener('click', startNight);

// Test with my smoke alarm: press the alarm's test button and see if the phone catches it, and how fast.
// Only the result is kept (when, caught or not, how many seconds), never sound.
const ALARM_TEST_KEY = 'echolens.alarmTests';
function renderAlarmTests() {
  const ul = $('atPast'), past = loadJSON(ALARM_TEST_KEY) || [];
  ul.textContent = '';
  for (const r of past.slice(-5).reverse()) {
    ul.appendChild(el('li', r.ok ? 'at-ok' : 'at-miss', `${new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}: ${r.ok ? `caught after ${r.secs} s` : 'not caught in 60 s'}`));
  }
}
function alarmTestDone(ok, secs) {
  const t = state.alarmTest;
  if (!t) return;
  clearInterval(t.timer);
  state.alarmTest = null;
  saveJSON(ALARM_TEST_KEY, [...(loadJSON(ALARM_TEST_KEY) || []), { at: Date.now(), ok, ...(ok ? { secs } : {}) }].slice(-20));
  $('atStatus').className = 'at-status ' + (ok ? 'at-ok' : 'at-miss');
  $('atStatus').textContent = ok
    ? `Caught it after ${secs} seconds. Sightline heard your smoke alarm from here.`
    : 'Not caught in 60 seconds. Try the phone closer to the alarm, hold the test button longer, and check that Sound alerts and Alarm are on. Keep your smoke alarm with a strobe or bed shaker either way.';
  $('atGo').textContent = 'Test again';
  $('atGo').disabled = false;
  renderAlarmTests();
  if (t.startedHere && state.listening) stopListening();
}
function alarmTestHeard() {
  const t = state.alarmTest;
  if (t) alarmTestDone(true, Math.max(0.1, Math.round((Date.now() - t.start) / 100) / 10));
}
$('alarmTestBtn').addEventListener('click', () => { $('atStatus').textContent = ''; $('atStatus').className = 'at-status'; renderAlarmTests(); open($('alarmTestDlg')); });
$('atGo').addEventListener('click', async () => {
  if (!S.soundAlerts || S.alertTypes.alarm === false) { $('atStatus').textContent = 'Turn on Sound alerts and the Alarm sound in Settings first.'; return; }
  if (state.night) { $('atStatus').textContent = 'Stop night guard first: it keeps its own alarm going.'; return; }
  const startedHere = !state.listening;
  if (startedHere) await startListening();
  if (!state.listening) { $('atStatus').textContent = 'Sightline couldn\'t use the microphone, so it can\'t listen.'; return; }
  const t = { start: Date.now(), startedHere };
  state.alarmTest = t;
  $('atGo').disabled = true;
  const tick = () => {
    const left = 60 - Math.floor((Date.now() - t.start) / 1000);
    if (left <= 0) alarmTestDone(false);
    else $('atStatus').textContent = `Listening… press the alarm's test button now. ${left} s left.`;
  };
  tick();
  t.timer = setInterval(tick, 1000);
});
$('alarmTestDlg').addEventListener('close', () => { if (state.alarmTest) { clearInterval(state.alarmTest.timer); const t = state.alarmTest; state.alarmTest = null; $('atGo').disabled = false; $('atGo').textContent = 'Start listening'; if (t.startedHere && state.listening) stopListening(); } });
$('nightStop').addEventListener('click', stopNight);
$('nightAwake').addEventListener('click', nightAwake);
$('night').addEventListener('cancel', e => e.preventDefault()); // the Back key must not end night guard by accident

// ---------- while you were away ----------
function cameBack(now = Date.now()) {
  const s = away.back(now);
  if (!s) return;
  $('awayTitle').textContent = `While you were away (${s.minutes} min)`;
  const ul = $('awayList');
  ul.textContent = '';
  for (const it of awayItems(s)) ul.appendChild(el('li', 'away-' + it.level, it.text));
  $('away').className = 'away-card' + (s.urgent ? ' urgent' : '');
  $('away').dataset.since = s.since;
  $('away').hidden = false;
  if (s.urgent) { buzz(SOUND_TYPES.alarm.vibrate); if (S.flash) flashScreen('urgent'); }
}
$('awayOk').addEventListener('click', () => { $('away').hidden = true; });
$('awayRecap').addEventListener('click', () => {
  const since = Number($('away').dataset.since);
  $('away').hidden = true;
  openRecap(transcript.lines.filter(l => l.at >= since), 'While you were away');
});
$('awayShow').addEventListener('click', () => {
  const since = Number($('away').dataset.since);
  const first = [...$('lines').children].find(p => Number(p.dataset.at) >= since);
  $('away').hidden = true;
  if (first) first.scrollIntoView({ block: 'start' });
});
window.addEventListener('pagehide', () => { if (state.listening) saveSession(); });

// ---------- demo ----------
// While the demo plays it is watch-only: taps and keys do nothing, except "Back to home".
function demoExitShow(on) {
  const b = $('demoHome');
  document.body.classList.toggle('demo-on', on);
  b.hidden = !on;
  try { if (b.showPopover) { if (b.matches(':popover-open')) b.hidePopover(); if (on) b.showPopover(); } } catch { /* no popover support: it stays a fixed button */ }
}
for (const type of ['click', 'pointerdown', 'mousedown', 'touchstart', 'keydown', 'submit', 'input', 'change', 'contextmenu']) {
  window.addEventListener(type, (e) => {
    if (!state.demo || !e.isTrusted) return; // the demo's own clicks still work
    if (e.target && e.target.closest && e.target.closest('#demoHome')) return;
    if (type === 'keydown' && (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') && document.activeElement === $('demoHome')) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  }, { capture: true, passive: false });
}
$('demoHome').addEventListener('click', () => {
  stopDemo(false);
  showStep(0); open($('welcome'));
  document.querySelector('#welcome .steps').scrollTop = 0;
});

function startDemo() {
  if (state.listening) stopListening();
  stopDemo(false);
  state.demo = true;
  demoExitShow(true);
  forgetVoices();
  const name = activeNames()[0] || 'Alex';
  notice('Demo: the microphone is off. Watch the captions and alerts.', { tone: 'info', sticky: true });
  for (const step of DEMO_SCRIPT) {
    state.demoTimers.push(setTimeout(() => {
      if (step.note) notice(`Demo ${step.note}`, { tone: 'info', sticky: true });
      if (step.act) demoAct(step.act);
      if (step.interim) onInterim(step.interim.replace('{name}', name));
      if (step.final) {
        const words = step.final.replace('{name}', name);
        onFinal(words, step.confidence, step.tone || '', step.voice);
        if (S.voiceFeel) buzz(wordTaps(words, step.tone));
      }
      if (step.tag) addTag(step.tag, false);
      if (step.sound) raiseAlert(step.sound);
      if (step.end) stopDemo(true);
    }, step.at));
  }
  setStatus();
}

// The demo's tour of the other screens. Nothing here uses the microphone.
const DEMO_LYRICS = ['Shine on through the night', 'we can sing until the light'];
function demoAct(act) {
  if (act === 'dismiss') $('alertClose').click();
  if (act === 'card') openShow(SHOW_CARDS[0].text, false);
  if (act === 'reply') { $('showText').textContent = QUICK_PHRASES[0]; $('editShowBtn').hidden = true; }
  if (act === 'closeShow') close($('show'));
  if (act === 'recap') openRecap();
  if (act === 'closeRecap') close($('recapDlg'));
  if (act === 'map') { renderHomeMap(); open($('homeMap')); }
  if (act === 'closeMap') close($('homeMap'));
  if (act === 'music') {
    musicDet = new BeatDetector(); musicSamples = 0; musicStartedMic = false;
    $('musicBpm').textContent = 'Listening for a beat…';
    $('musicLyrics').textContent = '';
    $('musicNote').textContent = 'Demo: a made-up beat at 120 beats a minute.';
    open($('music')); state.music = true;
    const RATE = 44100, BLOCK = 2048; let n = 0;
    clearInterval(state.demoBeat);
    state.demoBeat = setInterval(() => {
      const blk = new Float32Array(BLOCK);
      for (let i = 0; i < BLOCK; i++) { const t = (n * BLOCK + i) / RATE, k = t % 0.5; blk[i] = 0.6 * Math.exp(-k / 0.06) * Math.sin(2 * Math.PI * 60 * k); }
      levelRing.push(0.05 + 0.25 * Math.abs(Math.sin(n / 5))); if (levelRing.length > 48) levelRing.shift();
      n++; musicBlock(blk, RATE);
    }, BLOCK / RATE * 1000);
    state.demoTimers.push(setTimeout(() => flowLyrics(DEMO_LYRICS[0]), 1200), setTimeout(() => flowLyrics(DEMO_LYRICS[1]), 3400));
  }
  if (act === 'closeMusic') { clearInterval(state.demoBeat); close($('music')); }
  if (act === 'voiceView') { openVoiceView(); demoVoices(); }
  if (act === 'closeVoiceView') closeVoiceView();
}

function stopDemo(finished) {
  state.demoTimers.forEach(clearTimeout);
  state.demoTimers = [];
  clearInterval(state.demoBeat); clearInterval(state.demoVoice);
  if (state.demo) for (const id of ['show', 'recapDlg', 'homeMap', 'music', 'voiceView']) close($(id));
  if (state.demo && !$('alert').hidden && $('alert').classList.contains('urgent')) $('alertClose').click();
  const was = state.demo;
  state.demo = false;
  demoExitShow(false);
  alerter.lastFired = {};
  if (was) {
    $('interim').textContent = '';
    if (finished) notice('That was the demo. Tap Start to use it for real.', { tone: 'ok', sticky: true, action: 'Start now', onAction: startListening });
    else notice(null);
  }
  setStatus();
}

// ---------- dialogs ----------
function open(d) { if (!d.open) d.showModal(); if (state.demo) demoExitShow(true); } // keep the demo's way out on top
function close(d) { if (d.open) d.close(); }
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('cancel', (e) => { if (state.demo) e.preventDefault(); }); // Esc can't close the demo's screens
  d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'welcome') close(d); });
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => close(d)));
});

// Welcome
let step = 0;
let homePlay = null, homePhone = null;
function showStep(i) {
  step = i;
  $('welcome').classList.toggle('at-home', i === 0);
  if (i === 0) import('./play.js').then(m => { homePlay = m.mountPlay($('homePlay')) || homePlay; }).catch(() => {});
  if (i === 0) import('./phone3d.js').then(m => { homePhone = m.mountPhone($('phone3d'), { scroller: document.querySelector('#welcome .steps') }) || homePhone; homePhone && homePhone.play(); m.reveal(document.querySelector('#welcome .home')); import('./motion.js').then(x => x.mountHome(document.querySelector('#welcome .home'), { phone: homePhone, scroller: document.querySelector('#welcome .steps') })); }).catch(() => {});
  else if (homePhone) homePhone.pause();
  else if (homePlay) homePlay.stop();
  document.querySelectorAll('#welcome .step').forEach(s => { s.hidden = Number(s.dataset.step) !== i; });
  const first = document.querySelector(`#welcome .step[data-step="${i}"] h1, #welcome .step[data-step="${i}"] h2`);
  if (first) { first.tabIndex = -1; first.focus(); }
}
document.querySelectorAll('#welcome [data-next]').forEach(b => b.addEventListener('click', () => {
  // already set up: "Open the app" goes straight in, but "Set it up" always asks the setup questions again
  if (step === 0 && S.onboarded && b.hasAttribute('data-open')) { close($('welcome')); return; }
  if (step === 2) { S.names = parseNames($('welcomeName').value); save(); renderWatch(); }
  showStep(step + 1);
}));
function finishWelcome() {
  const typed = parseNames($('welcomeName').value);
  if (typed.length) S.names = typed;
  S.onboarded = true;
  save();
  close($('welcome'));
  renderWatch();
}
$('welcomeAllow').addEventListener('click', () => { finishWelcome(); startListening(); });
$('welcomeLater').addEventListener('click', () => { finishWelcome(); notice('Tap Start whenever you\'re ready.', { tone: 'info' }); });
$('demoFromWelcome').addEventListener('click', () => { S.onboarded = true; save(); close($('welcome')); startDemo(); });
$('welcomeTestBuzz').addEventListener('click', () => {
  buzz(SOUND_TYPES.name.vibrate);
  $('welcomeBuzzNote').textContent = canVibrate
    ? 'Three quick taps means your name. If you felt nothing, check that vibration is on in your phone\'s settings.'
    : 'This browser can\'t vibrate (iPhones don\'t allow it), so Sightline flashes the screen instead.';
  flashScreen('attention');
});

// Settings
function openSettings() {
  $('sizeRange').value = S.textSize;
  $('sizePreview').style.fontSize = S.textSize + 'px';
  $('sizePreview').style.fontWeight = S.boldText ? '700' : '400';
  document.querySelectorAll('[data-theme-pick]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themePick === S.theme)));
  renderHearing(); renderStrobe();
  $('langSelect').value = S.language;
  $('transSelect').value = S.translateTo;
  $('uiLangSelect').value = uiLang();
  for (const [id, key] of [['optCaptions', 'captions'], ['optTags', 'soundTags'], ['optUnsure', 'showUnsure'], ['optBold', 'boldText'],
    ['optSound', 'soundAlerts'], ['optVibrate', 'vibrate'], ['optFlash', 'flash'], ['optTorch', 'torch'], ['optLoudAlarm', 'loudAlarm'], ['optChime', 'alertChime'],
    ['optAwake', 'keepAwake'], ['optHistory', 'saveHistory'], ['optVoiceFeel', 'voiceFeel'], ['optVoiceTone', 'voiceTone'], ['optMoods', 'moods'], ['optPace', 'pace'], ['optAmbient', 'ambient'], ['optVoices', 'voices'],
    ['optPlain', 'plainEnglish'], ['opt911', 'show911']]) $(id).checked = !!S[key];
  $('helpName').value = S.helpName;
  for (const [id, key] of [['optNotify', 'notify'], ['optDirection', 'direction'], ['optSwapSides', 'swapSides']]) $(id).checked = !!S[key];
  renderDirectionNote();
  $('helpNumber').value = S.helpNumber;
  $('namesInput').value = S.names.join(', ');
  $('wordsInput').value = (S.myWords || []).join(', ');
  renderFixes();
  $('optVibrate').disabled = !canVibrate;
  $('vibrateNote').textContent = canVibrate ? '' : 'This browser can\'t vibrate (iPhones don\'t allow it). Keep "Flash the screen" on.';
  renderTypeList();
  syncFeelPick();
  syncEnginePick();
  $('eraseAll').textContent = 'Erase everything Sightline saved';
  eraseArmed = false;
  open($('settings'));
}
const LEVEL_WORDS = { urgent: 'Urgent: long buzz, red flash', attention: 'Buzz and flash', info: 'Short buzz' };
function renderTypeList() {
  const list = $('typeList');
  list.textContent = '';
  for (const [k, def] of Object.entries(SOUND_TYPES)) {
    if (k === 'loud') continue;
    const li = el('li');
    const lab = el('label');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = !!S.alertTypes[k];
    cb.addEventListener('change', () => { S.alertTypes[k] = cb.checked; save(); renderWatch(); });
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + def.icon);
    icon.appendChild(use);
    const words = el('span');
    words.append(document.createTextNode(def.title), el('span', 'lvl', LEVEL_WORDS[def.level]));
    lab.append(cb, icon, words);
    const feel = el('button', 'feel', 'Feel');
    feel.setAttribute('aria-label', `Feel the ${def.title.toLowerCase()} buzz`);
    feel.addEventListener('click', () => { buzz(def.vibrate); flashScreen(def.level); });
    li.append(lab, feel);
    list.appendChild(li);
  }
}
$('settingsBtn').addEventListener('click', openSettings);
$('sizeRange').addEventListener('input', (e) => {
  S.textSize = clamp(Number(e.target.value), 18, 72);
  $('sizePreview').style.fontSize = S.textSize + 'px';
  applyLook(); save();
});
document.querySelectorAll('[data-theme-pick]').forEach(b => b.addEventListener('click', () => {
  S.theme = b.dataset.themePick; applyLook(); save();
  document.querySelectorAll('[data-theme-pick]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
}));
$('langSelect').addEventListener('change', (e) => {
  S.language = e.target.value; save(); setupTranslator(true);
  if (state.recog) { try { state.recog.abort(); } catch { /* it restarts with the new language */ } }
  if (state.asrOn) startPrivate(); // the right model for the new language
});
$('transSelect').addEventListener('change', (e) => { S.translateTo = e.target.value; save(); setupTranslator(true); });
$('uiLangSelect').addEventListener('change', (e) => { S.uiLang = e.target.value; save(); location.reload(); });
document.querySelectorAll('[data-ui-lang]').forEach(b => b.addEventListener('click', () => { S.uiLang = b.dataset.uiLang; save(); location.reload(); }));

// ---------- Translate captions (Chrome's built-in translator, on the device) ----------
// Every language the translator knows. Each line's language is detected, so a linked phone that
// hears another language is translated too.
for (const [code, name] of SPEECH_LANGS) if (![...$('langSelect').options].some(o => o.value === code)) $('langSelect').append(new Option(name, code));
for (const [code, name] of TRANSLATE_LANGS) if (![...$('transSelect').options].some(o => o.value === code)) $('transSelect').append(new Option(name, code));
for (const sel of ['langSelect', 'transSelect']) {
  const first = $(sel).options[0].value === '' ? [...$(sel).options].slice(0, 1) : [];
  const rest = [...$(sel).options].filter(o => o.value !== '').sort((a, b) => a.text.localeCompare(b.text));
  $(sel).replaceChildren(...first, ...rest);
}
function transNote(text) { $('transNote').textContent = text; }
// one translator per pair of languages, made once
function pairTranslator(from, to, gesture = false) {
  const key = from + '>' + to;
  if (translator.pairs.has(key)) return translator.pairs.get(key);
  const T = window.Translator;
  const p = (async () => {
    if (!T) return null;
    let a = 'unavailable';
    try { a = await T.availability({ sourceLanguage: from, targetLanguage: to }); } catch { /* treated as unavailable */ }
    if (a === 'unavailable' || (a !== 'available' && !gesture)) return null;
    return T.create({ sourceLanguage: from, targetLanguage: to, monitor(m) {
      m.addEventListener('downloadprogress', e => transNote(`Downloading the translator: ${Math.round((e.loaded || 0) * 100)}%`));
    } }).catch(() => null);
  })();
  translator.pairs.set(key, p);
  p.then(t => { if (!t) translator.pairs.delete(key); });
  return p;
}
async function setupTranslator(gesture = false) {
  const from = baseLang(S.language), to = baseLang(S.translateTo);
  if (!S.translateTo) {
    const had = !!translator.obj; translator.obj = null; translator.key = '';
    transNote('');
    if (had) rerenderLines();
    return;
  }
  const T = window.Translator;
  if (!T) { translator.obj = null; transNote('Translating needs Chrome or Edge on a computer (version 138 or newer). Captions still work in the language people speak.'); return; }
  if (!translator.detector && window.LanguageDetector) {
    try { translator.detector = await window.LanguageDetector.create(); } catch { translator.detector = null; }
  }
  // the translator for the language people speak here; other languages are added when they're heard
  const key = from + '>' + to;
  if (translator.obj && translator.key === key) return;
  if (from === to) {
    translator.obj = { same: true }; translator.key = key;
    transNote('Lines in other languages (from a linked phone, say) will be translated. Lines already in this language stay as they are.');
    return;
  }
  let a = 'unavailable';
  try { a = await T.availability({ sourceLanguage: from, targetLanguage: to }); } catch { /* treated as unavailable */ }
  if (a === 'unavailable') { translator.obj = null; transNote('This browser can\'t translate between those two languages yet.'); return; }
  if (a !== 'available' && !gesture) { transNote('Pick the language again here to download the translator.'); return; }
  transNote(a === 'available' ? 'Starting the translator…' : 'Downloading the translator to this device…');
  const t = await pairTranslator(from, to, gesture);
  if (!t) { transNote('The translator couldn\'t start. Try picking the language again.'); return; }
  translator.obj = t; translator.key = key;
  transNote('Translating on this device. The words don\'t leave the phone. The original is shown small under each line.');
  rerenderLines();
}
// which language a line is in: detected when the browser can, otherwise the language set for this phone
async function lineLanguage(text) {
  const d = translator.detector;
  if (d && text.split(/\s+/).length >= 3) {
    try {
      const [top] = await d.detect(text);
      if (top && top.confidence >= 0.6 && top.detectedLanguage !== 'und') return baseLang(top.detectedLanguage);
    } catch { /* fall back below */ }
  }
  return baseLang(S.language);
}
async function translateLine(line, p) {
  const obj = translator.obj, text = line.text, to = baseLang(S.translateTo);
  line.transOf = text;
  const from = await lineLanguage(text);
  if (from === to) { line.trans = ''; return; }
  const t = from === baseLang(S.language) && !obj.same ? obj : await pairTranslator(from, to, false);
  if (!t) { line.trans = ''; return; }
  try { line.trans = await t.translate(text); } catch { line.trans = ''; return; }
  if (obj !== translator.obj || line.text !== text) return;
  if (p.isConnected) fillLineEl(p, line);
  renderF2F();
}
setupTranslator(false);

function bindToggle(id, key, after) {
  $(id).addEventListener('change', (e) => { S[key] = e.target.checked; save(); if (after) after(); setStatus(); });
}
bindToggle('optCaptions', 'captions', () => {
  if (!state.listening) return;
  if (S.captions) {
    if (usePrivate()) captionsOn();
    else if (SR) {
      if (!state.micShared) stopAudio(); // give the mic back to captions on phones that can't share it
      state.recogWanted = true; startRecognition();
    }
  } else {
    stopRecognition();
    stopPrivate();
    $('unclear').hidden = true;
    if (!state.audio) getMic().then(startAudio).catch(() => {});
  }
});
bindToggle('optTags', 'soundTags', () => { if (S.soundTags && state.audio) loadClassifier(); });
bindToggle('optUnsure', 'showUnsure', rerenderLines);
bindToggle('optPlain', 'plainEnglish', rerenderLines);
bindToggle('opt911', 'show911');
bindToggle('optBold', 'boldText', () => { applyLook(); $('sizePreview').style.fontWeight = S.boldText ? '700' : '400'; });
function voiceSettingChanged() {
  if (!state.listening || !state.micShared) return;
  // the microphone is reopened so loud and quiet voices aren't evened out by automatic gain
  if (state.audio) stopAudio();
  if (S.soundAlerts || S.soundTags || S.voiceFeel || S.voiceTone || S.voices) getMic().then(startAudio).catch(() => {});
}
bindToggle('optVoiceFeel', 'voiceFeel', () => { voiceSettingChanged(); if (S.voiceFeel) tryVoiceFeel(); });
bindToggle('optVoiceTone', 'voiceTone', () => { voiceSettingChanged(); rerenderLines(); });
bindToggle('optMoods', 'moods', () => rerenderLines());
bindToggle('optPace', 'pace', () => renderPace());
bindToggle('optAmbient', 'ambient', () => showAmbient(null, 0));
bindToggle('optVoices', 'voices', () => { voiceSettingChanged(); rerenderLines(); });
bindToggle('optNotify', 'notify', async () => {
  if (S.notify && !(await askNotify())) { S.notify = false; $('optNotify').checked = false; save(); }
  else if (S.notify) notifyWatch('Alerts on your watch are on', 'This is how Sightline alerts will look.', 'info', [200], 'test');
});
bindToggle('optDirection', 'direction', () => { renderDirectionNote(); voiceSettingChanged(); rerenderLines(); });
bindToggle('optSwapSides', 'swapSides', rerenderLines);
$('helpName').addEventListener('change', e => { S.helpName = e.target.value.trim().slice(0, 30); save(); });
$('helpNumber').addEventListener('change', e => { S.helpNumber = e.target.value.trim().slice(0, 24); save(); });
// A sample: "Hi, how ARE you?" said normally, with the last two words loud, then a whisper.
function tryVoiceFeel() {
  const n = wordTaps('Hi, how', ''), l = wordTaps('are you?', 'loud'), q = wordTaps('see you later', 'quiet');
  buzz([...n, 170, ...l, 600, ...q]);
}
$('voiceFeelTry').addEventListener('click', tryVoiceFeel);
function syncFeelPick() {
  document.querySelectorAll('[data-feel-pick]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.feelPick === S.feelStyle)));
}
document.querySelectorAll('[data-feel-pick]').forEach(b => b.addEventListener('click', () => {
  S.feelStyle = b.dataset.feelPick; save(); syncFeelPick();
  if (canVibrate) navigator.vibrate(0);
}));
$('openLipFromSettings').addEventListener('click', () => { close($('settings')); openLip(); });
bindToggle('optSound', 'soundAlerts', () => {
  if (!state.listening) return;
  if (S.soundAlerts && !state.audio && state.micShared) getMic().then(startAudio).catch(() => {});
  if (S.soundAlerts && state.audio) loadClassifier();
});
bindToggle('optVibrate', 'vibrate');
bindToggle('optFlash', 'flash');
bindToggle('optTorch', 'torch', () => { if (S.torch) blinkTorch(1); });
bindToggle('optLoudAlarm', 'loudAlarm', () => { if (S.loudAlarm) loudAlarmCtx(); }); // unlock sound while we have a tap
bindToggle('optChime', 'alertChime', () => { if (S.alertChime) playChime(); });
document.querySelectorAll('[data-hearing]').forEach(b => b.addEventListener('click', () => setHearing(b.dataset.hearing)));
document.querySelectorAll('[data-strobe]').forEach(b => b.addEventListener('click', () => setStrobe(b.dataset.strobe)));
$('loudAlarmTry').addEventListener('click', () => {
  if (state.loud) { stopLoudAlarm(); $('loudAlarmTry').textContent = 'Try it'; return; }
  startLoudAlarm(4000); $('loudAlarmTry').textContent = 'Stop';
  setTimeout(() => { $('loudAlarmTry').textContent = 'Try it'; }, 4000);
});
bindToggle('optAwake', 'keepAwake', () => { if (S.keepAwake && state.listening) keepAwake(); else releaseAwake(); });
bindToggle('optHistory', 'saveHistory');
$('namesInput').addEventListener('change', (e) => { S.names = parseNames(e.target.value); save(); renderWatch(); rerenderLines(); });
$('wordsInput').addEventListener('change', (e) => { S.myWords = wordsToKnowList(e.target.value); e.target.value = S.myWords.join(', '); save(); });
$('replayWelcome').addEventListener('click', () => { close($('settings')); showStep(0); open($('welcome')); });
$('homeBtn').addEventListener('click', () => { showStep(0); open($('welcome')); document.querySelector('#welcome .steps').scrollTop = 0; });

// ---------- Training, inside the app: tap the Sightline logo 10 times ----------
// A small box asks for the lab password (the same lock as lab.html: it opens the site key with AES-GCM).
// The lab then opens here, and what it trains is switched on in this app at once (no export, no copy).
const logoTaps = [];
document.addEventListener('click', (e) => {
  if (!e.target.closest('#homeBtn, .home-brand')) return;
  const now = Date.now();
  logoTaps.push(now);
  while (logoTaps.length && now - logoTaps[0] > 6000) logoTaps.shift();
  if (logoTaps.length < 10) return;
  logoTaps.length = 0;
  close($('welcome'));
  openTrainingDoor();
}, true);
// Asked once per phone: after the right password, the 10 taps go straight to training
async function openTrainingDoor() {
  const { loadLock, isTrusted } = await import('./lablock.js');
  const lock = await loadLock();
  if ((lock && isTrusted(lock)) || (!lock && sessionStorage.getItem('echolens.lab.unlock'))) { openTraining(); return; }
  $('trainPass').value = '';
  $('trainGateNote').textContent = 'For the Sightline team. What you train is used by this app straight away.';
  open($('trainGate'));
  $('trainPass').focus();
}
$('trainGateForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('trainPass').value;
  $('trainGo').disabled = true;
  $('trainGateNote').textContent = 'Checking…';
  try {
    // the lab's lock: a GitHub key locked with the password (lab-key.json), or just the password's hash (lab-lock.json)
    const { loadLock, checkLock, trust } = await import('./lablock.js');
    const lock = await loadLock();
    if (lock) { if (!(await checkLock(lock, pw))) throw new Error('That isn\'t the lab password.'); trust(lock); }
    else await (await import('./sitewrite.js')).openSiteKey(pw);
    sessionStorage.setItem('echolens.lab.unlock', pw); // this tab only, like the lab
    $('trainPass').value = '';
    close($('trainGate'));
    openTraining();
  } catch (err) {
    $('trainGateNote').textContent = /password/i.test(err.message) ? 'Wrong password.' : err.message;
    $('trainPass').select();
  }
  $('trainGo').disabled = false;
});
function openTraining() {
  if (state.listening) stopListening();
  $('trainFrame').src = 'lab.html?inapp=1';
  open($('trainDlg'));
}
$('trainDlg').addEventListener('close', () => {
  $('trainFrame').src = 'about:blank';
  // whatever was trained is already saved on this phone: use it now
  localModel = validModel(loadJSON(VOICE_MODEL_KEY)); pickVoiceModel();
  if (localModel) notice('Your new training is on in this app.', { tone: 'info' });
  // linked phones get it too
  if (localModel && room.sendTraining(localModel)) notice(`Your new training is on in this app, and was sent to ${room.peers.size} linked phone${room.peers.size === 1 ? '' : 's'}.`, { tone: 'info' });
  renderLink();
});
// the home page links scroll inside the dialog
document.querySelectorAll('#welcome .home-link[href^="#"]').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); document.querySelector(a.getAttribute('href')).scrollIntoView({ behavior: 'smooth' }); }));
let eraseArmed = false;
$('eraseAll').addEventListener('click', () => {
  if (!eraseArmed) { eraseArmed = true; $('eraseAll').textContent = 'Tap again to erase. This can\'t be undone.'; return; }
  try { for (const k of [KEY, HKEY, VOICE_MODEL_KEY, HOME_KEY, 'echolens.homeRecs', 'echolens.lab.trusted', 'echolens.lab.recs', 'echolens.lab.model', 'echolens.lab.ghToken', SOUND_LOG_KEY, 'echolens.alarmTests']) localStorage.removeItem(k); } catch { /* ignore */ }
  localModel = null; pickVoiceModel(); homeRecs = []; loadHomeModel(); renderHomeTrain();
  S = mergeSettings(null);
  S.onboarded = true; save();
  clearScreen();
  applyLook(); close($('settings')); renderWatch();
  notice('Everything Sightline saved is erased.', { tone: 'ok' });
});

// Clear the caption screen (two taps, so it can't happen by accident)
function clearScreen() {
  if (state.listening) saveSession();
  transcript.clear();
  forgetVoices();
  $('lines').textContent = '';
  lastLineEl = null;
  $('emptyState').hidden = false;
  $('alert').hidden = true;
  state.sessionStart = Date.now();
  renderF2F();
}
let clearArmed = 0;
$('clearBtn').addEventListener('click', () => {
  if (!clearArmed) {
    $('clearBtn').textContent = 'Tap again to clear';
    clearArmed = setTimeout(() => { clearArmed = 0; $('clearBtn').textContent = 'Clear'; }, 3000);
    return;
  }
  clearTimeout(clearArmed); clearArmed = 0;
  $('clearBtn').textContent = 'Clear';
  clearScreen();
});

// Text size
function bump(d) { S.textSize = clamp(S.textSize + d, 18, 72); applyLook(); save(); scrollDown(true); }
$('smallerBtn').addEventListener('click', () => bump(-4));
$('biggerBtn').addEventListener('click', () => bump(4));

// Main button
$('mainBtn').addEventListener('click', () => {
  if (state.demo) stopDemo(false);
  else if (state.listening) stopListening();
  else startListening();
});
$('alertClose').addEventListener('click', () => { $('alert').hidden = true; clearInterval(state.urgentTimer); stopLoudAlarm(); if (canVibrate) navigator.vibrate(0); });
$('noticeClose').addEventListener('click', () => notice(null));

// ---------- type, cards, speak ----------
for (const c of SHOW_CARDS) {
  const b = el('button', '', c.label);
  b.addEventListener('click', () => { close($('reply')); openShow(c.text, true); });
  $('cards').appendChild(b);
}
// Quick replies: one tap shows the reply big; on the big screen, the same replies swap it in a tap.
for (const p of QUICK_PHRASES) {
  const b = el('button', '', p);
  b.addEventListener('click', () => { close($('reply')); openShow(p, false); });
  $('phrases').appendChild(b);
  const q = el('button', '', p);
  q.addEventListener('click', () => { $('showText').textContent = p; $('showText').contentEditable = 'false'; $('editShowBtn').hidden = true; });
  $('showQuick').appendChild(q);
}
// Feedback: written here, then posted as a public GitHub issue or copied to send another way.
let feedbackKind = 'Problem';
function feedbackBody() {
  return `${$('feedbackText').value.trim()}\n\n---\nSightline web app, ${matchMedia('(pointer: coarse)').matches ? 'phone or tablet' : 'computer'}`;
}
function renderFeedback() {
  const text = $('feedbackText').value.trim();
  const title = `${feedbackKind}: ${text.split('\n')[0].slice(0, 70) || 'feedback'}`;
  $('feedbackPost').href = `https://github.com/rubberly/echolens/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(feedbackBody())}`;
  document.querySelectorAll('[data-fb-kind]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.fbKind === feedbackKind)));
}
document.querySelectorAll('[data-fb-kind]').forEach(b => b.addEventListener('click', () => { feedbackKind = b.dataset.fbKind; renderFeedback(); }));
$('feedbackText').addEventListener('input', renderFeedback);
$('feedbackBtn').addEventListener('click', () => { close($('settings')); renderFeedback(); open($('feedbackDlg')); });
$('feedbackPost').addEventListener('click', (e) => { if (!$('feedbackText').value.trim()) { e.preventDefault(); $('feedbackText').focus(); } });
$('feedbackCopy').addEventListener('click', async () => {
  if (!$('feedbackText').value.trim()) { $('feedbackText').focus(); return; }
  try { await navigator.clipboard.writeText(`${feedbackKind}\n${feedbackBody()}`); $('feedbackCopy').textContent = 'Copied'; }
  catch { $('feedbackCopy').textContent = 'Couldn\'t copy'; }
  setTimeout(() => { $('feedbackCopy').textContent = 'Copy'; }, 2000);
});

$('replyBtn').addEventListener('click', () => {
  $('speakNote').textContent = 'speechSynthesis' in window ? '' : 'This browser can\'t speak out loud. Use "Show it big".';
  open($('reply'));
});

function speakOut(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = S.language;
  state.speaking = true; // don't caption our own voice
  const done = () => { setTimeout(() => { state.speaking = false; }, 700); };
  u.onend = done; u.onerror = done;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  setTimeout(done, 15000);
}
function addYou(text) {
  const line = transcript.addYou(text);
  if (line) addLineEl(line);
  if (line) room.send(text, { typed: true });
}
$('speakBtn').addEventListener('click', () => {
  const text = $('replyText').value.trim();
  if (!text) { $('replyText').focus(); return; }
  speakOut(text);
  addYou(text);
  $('replyText').value = '';
  close($('reply'));
});
$('bigBtn').addEventListener('click', () => {
  const text = $('replyText').value.trim();
  if (!text) { $('replyText').focus(); return; }
  addYou(text);
  $('replyText').value = '';
  close($('reply'));
  openShow(text, false);
});

function openShow(text, isCard) {
  const t = $('showText');
  t.textContent = isCard && text === DEFAULT_SHOW_CARD && S.showCard ? S.showCard : text;
  t.contentEditable = 'false';
  $('editShowBtn').hidden = !isCard;
  $('editShowBtn').textContent = 'Edit';
  $('showInner').classList.remove('flipped');
  open($('show'));
}
$('flipBtn').addEventListener('click', () => $('showInner').classList.toggle('flipped'));
$('editShowBtn').addEventListener('click', () => {
  const t = $('showText');
  if (t.contentEditable === 'true') {
    t.contentEditable = 'false';
    S.showCard = t.innerText.trim(); save();
    $('editShowBtn').textContent = 'Edit';
  } else {
    t.contentEditable = 'true'; t.focus();
    $('editShowBtn').textContent = 'Save';
  }
});

// ---------- face to face ----------
function renderF2F() {
  if (!$('f2f').open) return;
  const box = $('f2fCaps');
  box.textContent = '';
  for (const l of transcript.lines.slice(-8)) {
    if (l.you) continue;
    box.appendChild(el('p', l.tag ? 'tag' : '', l.tag ? `[${l.text}]` : l.text));
  }
  box.scrollTop = box.scrollHeight;
}
$('f2fBtn').addEventListener('click', () => {
  open($('f2f'));
  renderF2F();
  if (!state.listening && !state.demo) startListening();
});
$('f2fForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('f2fInput').value.trim();
  if (!text) return;
  $('f2fMine').textContent = text;
  addYou(text);
  if ($('f2fSpeak').checked) speakOut(text);
  $('f2fInput').value = '';
});

// ---------- lip-reading ----------
// For people who lip-read (often people who lost hearing later in life): eyes stay on the speaker's face,
// the phone in your hand buzzes the whole time their voice is sounding. Lips show the shapes of words;
// the buzz adds what lips hide: when the voice is on, each syllable, stress, loudness and pauses.
// Captions stay hidden until you ask, so they back you up without pulling your eyes off their face.
let lipPeekTimer = 0;
function lastSpoken(n) {
  return transcript.lines.filter(l => !l.tag && !l.you).slice(-n);
}
function renderLip() {
  if (!$('lip').open) return;
  const box = $('lipReveal');
  const always = $('lipAlways').checked;
  const peeking = box.dataset.peek === '1';
  box.hidden = !(always || peeking);
  if (box.hidden) return;
  box.textContent = '';
  const lines = lastSpoken(always ? 3 : 2);
  if (!lines.length && !transcript.interim) box.appendChild(el('p', 'hint', 'No words caught yet.'));
  for (const l of lines) box.appendChild(el('p', '', l.text));
  if (transcript.interim) box.appendChild(el('p', 'lip-interim', transcript.interim));
}
function showLipVoice(kind, hearing = '') {
  if (!$('lip').open) return;
  $('lipRing').className = kind;
  $('lipState').textContent = kind ? (kind === 'loud' ? 'Talking loudly' : 'Talking') : hearing ? `Hearing: ${hearing}. Not buzzing` : 'Pause';
}
function lipTally() {
  const { got, missed } = state.lipScore;
  const n = got + missed;
  $('lipTally').textContent = n ? `Lip-read on your own: ${got} of ${n}` : '';
}
$('lipBtn').addEventListener('click', openLip);
function openLip() {
  state.lipMode = true;
  $('lipReveal').dataset.peek = '0';
  $('lipScore').hidden = true;
  $('lipRing').className = '';
  $('lipState').textContent = canVibrate ? 'Waiting for someone to talk' : 'Waiting for someone to talk. This phone can\'t vibrate, so watch the circle at the edge of your view.';
  $('lipModelNote').hidden = !voiceModel;
  if (voiceModel) $('lipModelNote').textContent = `Using ${voiceModelSource === 'yours' ? 'your training on this phone' : 'Sightline\'s trained sound types'}: ${voiceModel.classes.length} types of sound, buzzing only for Talking.${trainedSummary()}`;
  lipTally();
  open($('lip'));
  renderLip();
  if (!state.listening && !state.demo) startListening();
  else if (state.listening && !state.audio && state.micShared) getMic().then(startAudio).catch(() => {});
}
$('welcome').addEventListener('close', () => { if (homePlay) homePlay.stop(); if (homePhone) homePhone.pause(); });
$('lip').addEventListener('close', () => {
  state.lipMode = false;
  state.buzzing = false;
  if (canVibrate) navigator.vibrate(0);
});
$('lipPeek').addEventListener('click', () => {
  const box = $('lipReveal');
  box.dataset.peek = '1';
  renderLip();
  $('lipScore').hidden = !lastSpoken(1).length;
  clearTimeout(lipPeekTimer);
  lipPeekTimer = setTimeout(() => { box.dataset.peek = '0'; renderLip(); }, 12000);
});
function scoreLip(key) {
  state.lipScore[key]++;
  $('lipScore').hidden = true;
  $('lipReveal').dataset.peek = '0';
  renderLip();
  lipTally();
}
$('lipGot').addEventListener('click', () => scoreLip('got'));
$('lipMissed').addEventListener('click', () => scoreLip('missed'));
$('lipAlways').addEventListener('change', renderLip);
$('lipCard').addEventListener('click', () => openShow(SHOW_CARDS.find(c => /lip-read/.test(c.label)).text, true));

// ---------- history ----------
function saveSession() {
  if (!S.saveHistory) return;
  const lines = transcript.lines.filter(l => l.at >= state.sessionStart);
  if (!lines.some(l => !l.tag)) return;
  const text = lines.map(lineToText).join('\n').trim();
  const all = loadJSON(HKEY) || [];
  const id = state.sessionStart;
  const item = { id, start: state.sessionStart, end: Date.now(), lines: lines.filter(l => !l.tag).length, text };
  const idx = all.findIndex(h => h.id === id);
  if (idx >= 0) all[idx] = item; else all.unshift(item);
  saveJSON(HKEY, all.slice(0, 30));
}
function renderSoundLog() {
  const log = (loadJSON(SOUND_LOG_KEY) || []).filter(e => Date.now() - e.at < 24 * 3600e3);
  const box = $('soundLog');
  box.textContent = '';
  $('soundLogClear').hidden = !log.length;
  if (!log.length) { box.appendChild(el('li', 'hint', 'No sound alerts in the last 24 hours.')); return; }
  for (const e of log.slice().reverse()) {
    const def = SOUND_TYPES[e.type] || { title: e.type, level: 'attention' };
    const li = el('li', 'snd-' + def.level);
    li.append(el('span', 'snd-time', timeLabel(e.at) + (e.until ? '–' + timeLabel(e.until) : '')), el('span', 'snd-what', def.title + (e.n > 1 ? ` (${e.n} times)` : '') + (e.dir ? ` · ${e.dir}` : '')));
    box.appendChild(li);
  }
}
// Home map: a floor plan where each sound lights up the room it usually comes from.
const ROOM_AREA = { Outside: 'out', 'Front door': 'door', 'Living room': 'living', Kitchen: 'kitchen', Hallway: 'hall', Bedroom: 'bed', "Baby's room": 'baby', Bathroom: 'bath' };
function roomOf(type) { return (S.rooms && S.rooms[type]) || DEFAULT_ROOMS[type] || ''; }
function renderHomeMap() {
  const now = Date.now();
  const log = (loadJSON(SOUND_LOG_KEY) || []).filter(e => now - e.at < 24 * 3600e3);
  const plan = $('hmPlan');
  plan.textContent = '';
  for (const room of ROOMS) {
    const here = log.filter(e => roomOf(e.type) === room);
    const last = here.length ? Math.max(...here.map(e => e.until || e.at)) : 0;
    const box = el('div', 'hm-room' + (last && now - last < 10 * 60e3 ? ' hot' : last ? ' had' : ''));
    box.style.gridArea = ROOM_AREA[room];
    box.dataset.room = room;
    box.appendChild(el('b', '', room));
    for (const e of here.slice(-3).reverse()) {
      const def = SOUND_TYPES[e.type] || { title: e.type, icon: 'i-loud' };
      const row = el('small', 'hm-ev');
      const ic = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      ic.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', '#' + def.icon);
      ic.appendChild(use);
      row.append(ic, el('span', '', `${timeLabel(e.until || e.at)} ${def.title}`));
      box.appendChild(row);
    }
    plan.appendChild(box);
  }
  const rooms = $('hmRooms');
  if (!rooms.children.length) {
    for (const type of Object.keys(DEFAULT_ROOMS)) {
      const lab = el('label', '', SOUND_TYPES[type].title);
      const sel = el('select');
      sel.dataset.type = type;
      for (const r of ROOMS) sel.append(new Option(r, r));
      sel.addEventListener('change', () => { S.rooms = { ...(S.rooms || {}), [type]: sel.value }; save(); renderHomeMap(); });
      lab.appendChild(sel);
      rooms.appendChild(lab);
    }
  }
  for (const sel of rooms.querySelectorAll('select')) sel.value = roomOf(sel.dataset.type);
}
$('homeMapBtn').addEventListener('click', () => { close($('history')); renderHomeMap(); open($('homeMap')); });

function renderHistory() {
  renderSoundLog();
  const list = $('historyList');
  list.textContent = '';
  const all = loadJSON(HKEY) || [];
  if (!all.length) {
    list.appendChild(el('p', 'hint', S.saveHistory
      ? 'Nothing saved yet. Conversations appear here after you pause.'
      : 'Sightline isn\'t saving conversations. To keep them on this phone, turn on "Save conversations" in Settings.'));
  }
  const q = $('histSearch').value;
  const found = searchHistory(all, q);
  if (all.length && q.trim() && !found.length) list.appendChild(el('p', 'hint', `No saved conversation mentions "${q.trim()}".`));
  for (const { h, snippet, at, len } of found) {
    const card = el('div', 'hist-item');
    const title = el('h4', '', new Date(h.start).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
    const meta = el('p', '', `${h.lines} line${h.lines === 1 ? '' : 's'}`);
    const pre = el('div', 'hist-text', h.text);
    pre.hidden = true;
    const row = el('div', 'row');
    const mk = (label, fn, cls = 'secondary') => { const b = el('button', cls + ' grow', label); b.addEventListener('click', fn); row.appendChild(b); return b; };
    const readB = mk('Read', () => { pre.hidden = !pre.hidden; readB.textContent = pre.hidden ? 'Read' : 'Hide'; });
    // fix a wrong word in a saved conversation
    const editB = mk('Fix words', () => {
      if (card.querySelector('textarea')) return;
      pre.hidden = true; readB.textContent = 'Read';
      const ta = el('textarea', 'hist-edit'); ta.value = h.text; ta.rows = 10;
      ta.setAttribute('aria-label', 'Saved conversation: fix any wrong words, then Save');
      const save2 = el('button', 'primary', 'Save');
      const box = el('div', 'hist-fix'); box.append(ta, save2);
      card.appendChild(box); ta.focus();
      save2.addEventListener('click', () => {
        const all2 = loadJSON(HKEY) || [], item = all2.find(x => x.id === h.id);
        if (item && ta.value.trim() !== item.text) {
          learnFrom(item.text, ta.value);
          item.text = ta.value.trim(); item.fixed = true; saveJSON(HKEY, all2);
        }
        renderHistory();
      });
    });
    const copyB = mk('Copy', async () => { try { await navigator.clipboard.writeText(h.text); copyB.textContent = 'Copied'; } catch { copyB.textContent = 'Can\'t copy'; } });
    mk('Download', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([h.text], { type: 'text/plain' }));
      a.download = `Sightline ${new Date(h.start).toISOString().slice(0, 16).replace('T', ' ').replace(':', '-')}.txt`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    let armed = false;
    const delB = mk('Delete', () => {
      if (!armed) { armed = true; delB.textContent = 'Tap again'; return; }
      saveJSON(HKEY, (loadJSON(HKEY) || []).filter(x => x.id !== h.id));
      renderHistory();
    }, 'danger');
    card.append(title, meta);
    if (snippet) {
      const sn = el('p', 'hist-snippet');
      sn.append(snippet.slice(0, at), el('mark', '', snippet.slice(at, at + len)), snippet.slice(at + len));
      card.appendChild(sn);
    }
    card.append(row, pre);
    list.appendChild(card);
  }
}
$('historyBtn').addEventListener('click', () => { if (state.listening) saveSession(); renderHistory(); open($('history')); });
$('histSearch').addEventListener('input', renderHistory);
$('soundLogClear').addEventListener('click', () => { try { localStorage.removeItem(SOUND_LOG_KEY); } catch { /* nothing */ } renderSoundLog(); });

// Keyboard: space starts/pauses when nothing else has focus
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && (e.target === document.body || e.target === captionsEl) && !document.querySelector('dialog[open]')) {
    e.preventDefault(); $('mainBtn').click();
  }
});

// ---------- boot ----------
applyLook();
setStatus();
// The home page shows on first visit, with ?home=1, and on computers once per browser tab
// (a wide screen with a mouse, not the installed app, and not a demo or link-phones link).
function landsOnHome() {
  const q = new URLSearchParams(location.search);
  if (!S.onboarded || q.get('home') === '1') return true;
  if (q.has('demo') || q.has('room') || q.has('lab')) return false;
  const computer = matchMedia('(min-width: 900px) and (pointer: fine)').matches && !matchMedia('(display-mode: standalone)').matches;
  let seen = false;
  try { seen = sessionStorage.getItem('echolens.homeSeen') === '1'; sessionStorage.setItem('echolens.homeSeen', '1'); } catch {}
  return computer && !seen;
}
if (landsOnHome()) { showStep(0); open($('welcome')); }
const params = new URLSearchParams(location.search);
loadProductModel();
if (params.get('demo') === '1') { close($('welcome')); startDemo(); }
if ('serviceWorker' in navigator && params.get('nosw') !== '1') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Test hooks (used by the automated tests; harmless for users).
// ---------- private captions (speech to text on the phone) ----------
// Used when chosen in Settings, and always in browsers with no speech service (Firefox, some Androids).
const asr = new PrivateASR({ onText: text => onFinal(text, 1), onChange: () => { renderEngineNote(); renderPrivateInterim(); renderPrivateNotice(); } });
function usePrivate() { return S.engine === 'phone' || !SR; }
// Whisper base is more accurate (93% vs 90% of words, 83% vs 75% with people talking, in the accuracy lab)
// and fast with a graphics card; without one, tiny keeps up better.
function asrSize() { return S.asrSize === 'auto' || !S.asrSize ? (navigator.gpu ? 'base' : 'tiny') : S.asrSize; }
function mb(n) { return Math.round(n / 1e6); }
function renderEngineNote() {
  const n = $('engineNote');
  if (!n) return;
  if (!usePrivate()) { n.textContent = 'Fast. Your browser\'s speech service turns speech into words: Google in Chrome, Apple on iPhone. It needs the internet.'; return; }
  const why = S.engine !== 'phone' ? 'This browser has no speech service, so captions are made on the phone. ' : '';
  if (asr.state === 'loading') n.textContent = why + (asr.progress ? `Downloading the speech AI, once: ${mb(asr.progress.loaded)} of ${mb(asr.progress.total)} MB.` : 'Getting the speech AI ready…');
  else if (asr.state === 'failed') n.textContent = why + 'The speech AI couldn\'t load (it needs the internet the first time). ' + (SR ? 'Switch back to "Speech service" for now.' : '');
  else if (asr.state === 'ready') n.textContent = why + 'Ready. Whisper, a speech AI, runs on this phone: what people say is never sent anywhere, and it works offline. Words come a second or two after they are said.';
  else n.textContent = why + `Whisper, a speech AI, turns speech into words on this phone. Nothing is sent anywhere, and after a one-time download (about ${asrSize() === 'tiny' ? 40 : 80} MB) it works offline. Words come a second or two after they are said.`;
}
function renderPrivateInterim() {
  if (!state.asrOn || state.speaking) return;
  const t = asr.talking ? '…' : asr.working ? 'Writing it down…' : '';
  $('interim').textContent = t; $('f2fInterim').textContent = t;
}
function renderPrivateNotice() {
  if (!state.asrOn) return;
  if (asr.state === 'loading') notice(asr.progress ? `Getting private captions ready (one-time download): ${mb(asr.progress.loaded)} of ${mb(asr.progress.total)} MB` : 'Getting private captions ready…', { sticky: true, tone: 'info' });
  else if (asr.state === 'failed') notice('Private captions couldn\'t load. The first time, the phone needs the internet to download the speech AI.', { sticky: true, action: SR ? 'Use the speech service' : undefined, onAction: () => { S.engine = 'browser'; save(); stopPrivate(); captionsOn(); } });
  else if (asr.state === 'ready' && state.asrNotice) { state.asrNotice = false; notice('Private captions are on. Speech stays on this phone.', { tone: 'info' }); }
}
function startPrivate() {
  stopRecognition();
  state.asrOn = true; state.asrNotice = asr.state !== 'ready';
  asr.load(S.language, asrSize()).catch(() => {});
  if (state.listening && !state.audio) getMic().then(startAudio).catch(() => {});
  renderPrivateNotice();
}
function stopPrivate() {
  if (!state.asrOn) return;
  state.asrOn = false; state.asrTalking = false;
  asr.stop();
  $('interim').textContent = '';
}
function captionsOn() {
  if (usePrivate()) startPrivate();
  else if (SR) { stopPrivate(); state.recogWanted = true; startRecognition(); }
}
function syncEnginePick() {
  document.querySelectorAll('[data-engine-pick]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.enginePick === S.engine)));
  document.querySelectorAll('[data-asr-size]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.asrSize === S.asrSize)));
  $('asrSizeField').hidden = S.engine !== 'phone';
  renderEngineNote();
}
document.querySelectorAll('[data-asr-size]').forEach(b => b.addEventListener('click', () => {
  S.asrSize = b.dataset.asrSize; save(); syncEnginePick();
  if (state.asrOn) startPrivate(); else if (S.engine === 'phone') asr.load(S.language, asrSize()).catch(() => {});
}));
document.querySelectorAll('[data-engine-pick]').forEach(b => b.addEventListener('click', () => {
  S.engine = b.dataset.enginePick; save(); syncEnginePick();
  if (S.engine === 'phone') asr.load(S.language, asrSize()).catch(() => {}); // start the download right away
  if (state.listening && S.captions && !state.night) captionsOn();
}));

// ---------- catch me up ----------
function recapWho(l) { return l.from || (l.voice && voicesShown() ? voiceLabel(l.voice) : null); }
let recapLines = [];
function openRecap(lines = transcript.lines, title = 'Catch me up') {
  recapLines = lines;
  const r = recap(lines, { names: activeNames(), who: recapWho });
  $('recapTitle').textContent = title;
  const body = $('recapBody');
  body.textContent = '';
  if (!r.count) {
    $('recapMeta').textContent = '';
    body.appendChild(el('p', 'recap-empty', 'Nothing has been said yet. Start listening, and come back here when you need a quick recap.'));
  } else {
    $('recapMeta').textContent = `${r.count} line${r.count === 1 ? '' : 's'} in about ${r.minutes} min` +
      (r.people.length ? ` · ${r.people.map(p => p.name).join(', ')}` : '') + (r.topics.length ? ` · about ${r.topics.slice(0, 3).join(', ')}` : '');
    const section = (head, list, cls) => {
      if (!list.length) return;
      body.appendChild(el('h3', 'recap-head ' + cls, head));
      const ul = el('ul', 'recap-list');
      for (const l of list) {
        const li = el('li');
        const w = recapWho(l);
        if (w) li.appendChild(el('span', 'who', w));
        li.appendChild(el('span', 'txt', l.text));
        li.appendChild(el('span', 'time', timeLabel(l.at)));
        ul.appendChild(li);
      }
      body.appendChild(ul);
    };
    section('Asked you', r.questions, 'q');
    section('Plans, times, things to remember', r.plans, 'plan');
    section('Main points', r.points, 'point');
  }
  setupAISummary(r.count);
  open($('recapDlg'));
}
// Chrome's built-in AI (Gemini Nano, on the device) can write a summary where it's available.
async function setupAISummary(count) {
  $('recapAI').hidden = true; $('recapAIText').hidden = true; $('recapAINote').textContent = '';
  if (!count || !('Summarizer' in self)) return;
  try { if ((await self.Summarizer.availability()) === 'unavailable') return; } catch { return; }
  $('recapAI').hidden = false;
}
$('recapAIBtn').addEventListener('click', async () => {
  const note = $('recapAINote');
  $('recapAIBtn').disabled = true; note.textContent = 'Writing a summary on this device…';
  try {
    const s = await self.Summarizer.create({ type: 'key-points', format: 'plain-text', length: 'short',
      monitor: m => m.addEventListener('downloadprogress', e => { note.textContent = `Downloading the on-device AI: ${Math.round(e.loaded * 100)}%`; }) });
    const text = recapLines.filter(l => !l.tag).map(l => `${l.you ? 'Me' : recapWho(l) || 'Someone'}: ${l.text}`).join('\n');
    const out = await s.summarize(text.slice(-12000), { context: 'A conversation captioned for a deaf person. Say what they need to know.' });
    $('recapAIText').textContent = out; $('recapAIText').hidden = false; note.textContent = 'Written by Chrome\'s built-in AI on this device. It can be wrong.';
  } catch { note.textContent = 'The on-device AI isn\'t available right now.'; }
  $('recapAIBtn').disabled = false;
});
$('recapBtn').addEventListener('click', () => openRecap());
$('recapNotes').addEventListener('click', () => {
  const lines = recapLines.length ? recapLines : transcript.lines;
  const r = recap(lines, { names: activeNames(), who: recapWho });
  const html = classNotesHTML({ lines, r, who: recapWho });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = notesFileName();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  $('recapNotes').textContent = 'Saved to Downloads';
  setTimeout(() => { $('recapNotes').textContent = 'Save class notes'; }, 2500);
  window.__echoLastNotes = { html, text: classNotesText({ lines, r, who: recapWho }) }; // for the browser checks
});
$('recapCopy').addEventListener('click', async () => {
  const text = recapText(recap(recapLines, { names: activeNames(), who: recapWho }), recapWho);
  try { await navigator.clipboard.writeText(text); $('recapCopy').textContent = 'Copied'; } catch { $('recapCopy').textContent = 'Couldn\'t copy'; }
  setTimeout(() => { $('recapCopy').textContent = 'Copy'; }, 2000);
});

// ---------- link phones ----------
const room = new RoomLink({ onLine: showRoomLine, onChange: renderLink, onTraining: gotTraining });
// Sound training from a linked phone: asked first, then used on this phone like training made here
let trainingOffer = null; // waits in Link phones until it's answered
function gotTraining({ model, name }) {
  const m = validModel(model);
  if (!m) return;
  trainingOffer = { m, name };
  const ask = `${name} shared sound training (${m.classes.length} kinds of sound). Use it on this phone?`;
  $('linkOfferText').textContent = ask; $('linkOffer').hidden = false;
  notice(ask, { sticky: true, tone: 'info', action: 'Use it', onAction: useOffer });
}
function useOffer() {
  if (!trainingOffer) return;
  const { m, name } = trainingOffer;
  trainingOffer = null; $('linkOffer').hidden = true;
  saveJSON(VOICE_MODEL_KEY, m); localModel = m; pickVoiceModel(); renderLink();
  notice(`Using ${name}'s sound training.`, { tone: 'info' });
}
$('linkOfferUse').addEventListener('click', useOffer);
$('linkOfferNo').addEventListener('click', () => { trainingOffer = null; $('linkOffer').hidden = true; notice(''); });
$('linkTraining').addEventListener('click', () => {
  if (room.sendTraining(localModel)) $('linkNote').textContent = `Sent your sound training to ${room.peers.size} phone${room.peers.size === 1 ? '' : 's'}. They're asked before it's used.`;
});
function showRoomLine({ text, name, level, typed }) {
  const at = Date.now();
  const r = roomLineAction(transcript.lines.slice(-15), { text, at, level });
  if (r.action === 'skip') return;
  if (r.action === 'replace') {
    // the other phone was closer to the talker: its words replace this phone's
    Object.assign(r.twin, { text: capitalize(text.trim()), from: name, level, typed, confidence: 1 });
    const p = [...$('lines').children].find(x => Number(x.dataset.at) === r.twin.at);
    if (p) fillLineEl(p, r.twin);
    renderF2F();
    return;
  }
  const last = transcript.lines[transcript.lines.length - 1];
  const line = transcript.push({ text: capitalize(text.trim()), confidence: 1, at, from: name, typed, level, newTurn: !last || last.from !== name });
  transcript.lastSpeechAt = at;
  away.note({ kind: 'line', at });
  addLineEl(line);
  heardWords();
  checkName(text);
}
function renderLink() {
  const on = room.state === 'on';
  $('linkBtnText').textContent = on ? `Linked ${room.peers.size + 1}` : 'Link';
  $('linkBtn').classList.toggle('on', on);
  $('linkBtn').setAttribute('aria-label', on ? `Linked phones: ${room.peers.size + 1}. Open` : 'Link phones');
  $('linkOff').hidden = on; $('linkOn').hidden = !on;
  $('linkTraining').hidden = !(on && localModel && room.peers.size);
  if (on) {
    $('linkShowCode').textContent = room.code.replace(/(...)(...)/, '$1 $2');
    $('linkHow').textContent = 'On the other phones: open Sightline, tap Link, type this code. Or share the link.';
    $('linkPeers').textContent = room.peers.size ? `Linked with ${room.names.join(', ')}.` : 'Waiting for other phones…';
  }
  $('linkNote').textContent = room.state === 'joining' ? 'Linking…' : room.state === 'failed' ? room.error : '';
}
function linkName() { const n = $('linkName').value.trim().slice(0, 24); if (n !== S.myName) { S.myName = n; save(); room.setName(n || S.names[0] || 'Someone'); } return n || S.names[0] || 'Someone'; }
async function joinRoom(code) {
  const ok = await room.join(code, linkName());
  if (ok && !state.listening && !state.demo) startListening();
}
$('linkBtn').addEventListener('click', () => { $('linkName').value = S.myName || S.names[0] || ''; renderLink(); open($('linkDlg')); });
$('linkName').addEventListener('change', linkName);
$('linkStart').addEventListener('click', () => joinRoom(makeRoomCode(() => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32)));
$('linkJoinForm').addEventListener('submit', e => {
  e.preventDefault();
  const code = parseRoomCode($('linkCode').value);
  if (!code) { $('linkNote').textContent = 'A room code is 6 letters and numbers, like K7P 2QX.'; $('linkCode').focus(); return; }
  joinRoom(code);
});
$('linkLeave').addEventListener('click', () => room.leave());
$('linkShare').addEventListener('click', async () => {
  const url = new URL(location.href); url.search = ''; url.hash = ''; url.searchParams.set('room', room.code);
  const t = new URLSearchParams(location.search).get('linkTransport'); if (t) url.searchParams.set('linkTransport', t);
  try {
    if (navigator.share) await navigator.share({ title: 'Sightline room', text: `Join my Sightline room: ${room.code}`, url: url.href });
    else { await navigator.clipboard.writeText(url.href); $('linkNote').textContent = 'Link copied.'; }
  } catch { /* closed the share sheet */ }
});
// a shared link: ?room=CODE opens the dialog ready to join
{
  const code = parseRoomCode(new URLSearchParams(location.search).get('room'));
  if (code && S.onboarded) { $('linkCode').value = code; $('linkName').value = S.myName || S.names[0] || ''; renderLink(); open($('linkDlg')); }
}
renderLink();

renderHearing(); renderStrobe();

window.__echo = {
  get S() { return S; }, get nightNow() { return nightNow; }, knocks, knockHeard, aiRecent, doorEvidence, state, startLoudAlarm, stopLoudAlarm, playChime, setHearing, setStrobe, checkWake, musicBlock, startMusic, renderPace, renderHomeMap, paceEvents, vv, openVoiceView, ambient, ambientUpdate, showAmbient, transcript, alerter, unclear, voice, feelVoice, openLip, loadProductModel,
  get voiceModelSource() { return voiceModelSource; },
  asr, room, openRecap, showRoomLine, startPrivate, usePrivate, onFinal, onInterim, raiseAlert, away, cameBack, audioBlock, startNight, stopNight, dirRecent, get notified() { return state.notified || 0; }, speakers, get voiceSet() { return state.voiceSet; }, handleSpeechError, handleCategories, startDemo, stopDemo, addTag,
};


// ---------- Train my home (Settings): anyone, no password, this phone only ----------
loadHomeModel();
let homeRecs = loadRecs();
for (const k of HOME_SOUNDS) $('htSound').append(new Option(k.name, k.name));
for (const k of HOME_IGNORE) $('htIgnore').append(new Option(k.name, k.name));
const howOf = (list, name) => (list.find(k => k.name === name) || {}).how || '';
function renderHomeTrain() {
  $('htSoundHow').textContent = howOf(HOME_SOUNDS, $('htSound').value);
  $('htIgnoreHow').textContent = howOf(HOME_IGNORE, $('htIgnore').value);
  const n = name => homeRecs.filter(r => r.cls === name).length;
  $('htQuiet').textContent = `Record the quiet room (${Math.min(n(QUIET), NEED)} of ${NEED})`;
  $('htList').replaceChildren(...[...new Set(homeRecs.map(r => r.cls))].map(c => {
    const auto = homeRecs.some(r => r.cls === c && r.auto);
    const li = el('li', n(c) >= NEED ? 'ok' : '', `${c}: ${n(c)} recording${n(c) === 1 ? '' : 's'}${auto ? ' (learned by listening)' : ''}${n(c) < NEED ? ` (needs ${NEED})` : ''}`);
    const x = el('button', 'link-btn', 'Remove');
    x.setAttribute('aria-label', `Remove the ${c} recordings`);
    x.addEventListener('click', () => { homeRecs = homeRecs.filter(r => r.cls !== c); saveRecs(homeRecs); renderHomeTrain(); });
    li.append(' ', x);
    return li;
  }));
  $('htTrain').disabled = !readyToTrain(homeRecs);
  const saved = validModel(loadJSON(HOME_KEY));
  $('htUse').disabled = !saved; $('htUse').checked = !!homeModel;
  $('htResult').textContent = saved ? `Trained on ${new Date(saved.trainedAt).toLocaleDateString()}: ${saved.classes.filter(c => c !== QUIET).join(', ')}.` : '';
  $('homeTrainState').textContent = homeModel ? `Using your home training: ${homeModel.classes.filter(c => c !== QUIET).join(', ')}.` : 'Teach this phone your own doorbell, your dog, and the noises to leave alone. Stays on this phone.';
}
async function homeClassify() {
  if (!state.classifier && !window.__echoFakeYamnet) { $('htNote').textContent = 'Loading the sound AI…'; await loadClassifier(); }
  const classify = window.__echoFakeYamnet || (state.classifier && ((x, r) => state.classifier.classify(x, r)));
  if (!classify) throw new Error('The sound AI couldn\'t load. It needs the internet the first time.');
  return classify;
}
function homeTrainNow() {
  const m = trainHome(homeRecs);
  if (!m) { $('htResult').textContent = 'It didn\'t hear enough different sounds yet. Try again with more going on (talking, the TV), or record them yourself.'; return null; }
  saveJSON(HOME_KEY, m);
  loadHomeModel();
  if (state.audio) loadClassifier();
  renderHomeTrain();
  $('htResult').textContent = `Trained. This phone now knows: ${m.classes.filter(c => c !== QUIET).join(', ')}. It's on: test it by making the sound while Sightline listens.`;
  return m;
}
// Automatic: only after the person presses "Yes, listen and train my home"; Stop ends it early
let homeAuto = null;
async function homeAutoRun() {
  if (homeAuto) { homeAuto.stop = true; return; }
  const minutes = Number($('htMinutes').value) || 3;
  homeAuto = { stop: false };
  const btns = ['htQuiet', 'htSoundRec', 'htIgnoreRec', 'htTrain', 'htMinutes'];
  btns.forEach(id => { $(id).disabled = true; });
  $('htAuto').textContent = 'Stop listening';
  $('htHeard').textContent = '';
  try {
    state.homeTraining = true;
    const classify = await homeClassify();
    const secs = (window.__homeAutoSeconds || minutes * 60);
    const started = Date.now();
    const auto = await autoTrain(secs, classify, {
      stopped: () => homeAuto.stop,
      onTick: p => {
        $('htBar').style.width = Math.round(p * 100) + '%';
        const left = Math.max(0, Math.ceil(secs - (Date.now() - started) / 1000));
        $('htNote').textContent = `Listening and learning… ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left.`;
      },
      onHeard: counts => $('htHeard').replaceChildren(...Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => el('li', n >= 6 ? 'ok' : '', `${k}: ${Math.round(n / 2)} s`))),
    });
    homeRecs = homeRecs.filter(r => !r.auto).concat(auto);
    if (!saveRecs(homeRecs)) { homeRecs = homeRecs.filter(r => !r.auto); saveRecs(homeRecs); throw new Error('This phone\'s storage is full.'); }
    $('htNote').textContent = homeAuto.stop ? 'Stopped. Training on what it heard…' : 'Done listening. Training…';
    if (homeTrainNow()) $('htNote').textContent = 'Done. Your home training is on.';
  } catch (err) {
    $('htNote').textContent = /Permission|NotAllowed/i.test(err && err.name + err.message) ? 'The microphone is blocked. Allow it in the browser and try again.' : (err.message || 'Couldn\'t listen.');
  }
  state.homeTraining = false; homeAuto = null;
  $('htBar').style.width = '0';
  $('htAuto').textContent = 'Yes, listen and train my home';
  btns.forEach(id => { $(id).disabled = false; });
  renderHomeTrain();
}
async function homeRecord(name) {
  const btns = ['htQuiet', 'htSoundRec', 'htIgnoreRec', 'htTrain'];
  btns.forEach(id => { $(id).disabled = true; });
  try {
    state.homeTraining = true;
    const classify = await homeClassify();
    $('htNote').textContent = `Recording “${name}”… make the sound now.`;
    const secs = window.__homeRecSeconds || 8;
    const rec = await recordFrames(secs, classify, p => { $('htBar').style.width = Math.round(p * 100) + '%'; });
    const frames = framesFor(name, rec);
    if (!frames.length) { $('htNote').textContent = 'That one was too quiet to use. Try again, a little closer to the sound.'; }
    else {
      homeRecs.push({ cls: name, frames, at: Date.now() });
      if (!saveRecs(homeRecs)) { homeRecs.pop(); $('htNote').textContent = 'This phone\'s storage is full. Remove some recordings first.'; }
      else $('htNote').textContent = `Saved “${name}”.`;
    }
  } catch (err) {
    $('htNote').textContent = /Permission|NotAllowed/i.test(err && err.name + err.message) ? 'The microphone is blocked. Allow it in the browser and try again.' : (err.message || 'Couldn\'t record.');
  }
  state.homeTraining = false;
  $('htBar').style.width = '0';
  btns.forEach(id => { $(id).disabled = false; });
  renderHomeTrain();
}
$('homeTrainBtn').addEventListener('click', () => { renderHomeTrain(); open($('homeTrain')); });
$('htSound').addEventListener('change', renderHomeTrain);
$('htIgnore').addEventListener('change', renderHomeTrain);
$('htQuiet').addEventListener('click', () => homeRecord(QUIET));
$('htSoundRec').addEventListener('click', () => homeRecord($('htSound').value));
$('htIgnoreRec').addEventListener('click', () => homeRecord($('htIgnore').value));
$('htTrain').addEventListener('click', () => homeTrainNow());
$('htAuto').addEventListener('click', homeAutoRun);
$('homeTrain').addEventListener('close', () => { if (homeAuto) homeAuto.stop = true; });
$('htUse').addEventListener('change', () => {
  const m = validModel(loadJSON(HOME_KEY));
  if (m) { m.enabled = $('htUse').checked; saveJSON(HOME_KEY, m); }
  loadHomeModel(); renderHomeTrain();
});
$('htUndo').addEventListener('click', () => {
  homeRecs = []; saveRecs(homeRecs);
  try { localStorage.removeItem(HOME_KEY); } catch { /* nothing to remove */ }
  loadHomeModel(); renderHomeTrain();
  $('htNote').textContent = 'Erased. Sightline uses its built-in sounds again.';
});
renderHomeTrain();


// ---------- night guard: say when it can't listen ----------
// A web app can't listen in the background. If the page is hidden during night guard, a notification says so
// (it reaches a watch too), and coming back says for how long it was paused.
let nightHiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (!state.night) return;
  if (document.hidden) {
    nightHiddenAt = Date.now();
    notifyWatch('Night guard paused', 'Sightline can\'t listen while it\'s in the background or the phone is locked. Open it again to keep listening.', 'attention', [200, 100, 200], 'night-paused');
  } else if (nightHiddenAt) {
    const min = Math.round((Date.now() - nightHiddenAt) / 60000);
    nightHiddenAt = 0;
    $('nightMicNote').textContent = min >= 1 ? `Night guard couldn't listen for ${min} minute${min === 1 ? '' : 's'} while Sightline was in the background. It's listening again.` : 'Night guard is listening again.';
  }
});

// ---------- captions for videos, calls and recordings ----------
let media = null;
const mediaText = [];
function mediaUI(busy) {
  $('mediaStop').hidden = !busy;
  $('mediaFile').disabled = busy; $('mediaShare').disabled = busy;
  $('mediaSave').disabled = $('mediaCopy').disabled = busy || !mediaText.length;
}
function mediaLine({ text, at }) {
  mediaText.push(`[${timeStamp(at)}] ${text}`);
  const li = el('li', '', '');
  li.appendChild(el('span', 'media-at', timeStamp(at)));
  li.appendChild(el('span', 'media-txt', text));
  if (S.plainEnglish && baseLang(S.language) === 'en') {
    const pe = plainEnglish(text);
    for (const n of pe.notes) li.appendChild(el('span', 'plain-note', `“${n.phrase}” means: ${n.means}`));
  }
  $('mediaLines').appendChild(li);
  $('mediaSave').disabled = $('mediaCopy').disabled = false;
}
function getMedia() {
  if (!media) media = new MediaCaptions({ onLine: mediaLine, onStatus: t => { $('mediaStatus').textContent = t; } });
  return media;
}
$('mediaShareBox').hidden = !MediaCaptions.canShareAudio;
$('mediaBtn').addEventListener('click', () => open($('mediaDlg')));
function mediaReset() { mediaText.length = 0; $('mediaLines').textContent = ''; }
$('mediaFile').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  mediaReset(); mediaUI(true);
  try { await getMedia().captionFile(f, S.language, asrSize()); }
  catch (err) { $('mediaStatus').textContent = /decode|EncodingError/i.test(err && (err.name + err.message)) ? 'This file\'s sound couldn\'t be read. Try an MP3, M4A, WAV or MP4.' : (err.message || 'Couldn\'t caption this file.'); }
  mediaUI(false);
  e.target.value = '';
});
$('mediaShare').addEventListener('click', async () => {
  mediaReset(); mediaUI(true);
  try { await getMedia().captionShared(S.language, asrSize()); }
  catch (err) { $('mediaStatus').textContent = err.name === 'NotAllowedError' ? 'Nothing was shared.' : (err.message || 'Couldn\'t capture the sound.'); mediaUI(false); }
});
$('mediaStop').addEventListener('click', () => { if (media) media.stop(); mediaUI(false); });
$('mediaDlg').addEventListener('close', () => { if (media) media.stop(); mediaUI(false); });
$('mediaSave').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([mediaText.join('\n') + '\n'], { type: 'text/plain' }));
  a.download = 'echolens-captions.txt'; document.body.appendChild(a); a.click(); a.remove();
});
$('mediaCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(mediaText.join('\n')); $('mediaStatus').textContent = 'Copied.'; } catch { $('mediaStatus').textContent = 'Couldn\'t copy here. Use Save as text.'; }
});


// ---------- install on any device ----------
// Chrome and Edge (Android, Windows, ChromeOS, Linux, Mac) offer a real install prompt; iPhone, iPad,
// Mac Safari and Firefox get the exact steps for that device.
let installEvent = null;
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function deviceKind() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  if (/Macintosh/.test(ua)) return 'mac';
  return 'computer';
}
const INSTALL_STEPS = {
  iphone: {
    steps: ['Open Sightline in Safari. (On iOS 16.4 or later, Chrome and Edge work too.)', 'Tap the Share button: the square with an arrow pointing up.', 'Scroll down and tap Add to Home Screen, then Add.'],
    note: 'Sightline then opens from its own icon, full screen. Alerts and notifications work best this way on iPhone.',
  },
  android: {
    steps: ['If an Install now button shows above, tap it. That\'s all.', 'Otherwise, in Chrome tap the ⋮ menu at the top right, then Install app (or Add to Home screen).', 'Tap Install.'],
    note: 'Samsung Internet: tap the ≡ menu, then Add page to, then Home screen. Firefox: tap ⋮, then Install.',
  },
  computer: {
    steps: ['Open Sightline in Chrome or Edge.', 'Click the install icon at the right end of the address bar (a screen with a down arrow). Or open the ⋮ menu (Edge: … menu, then Apps) and choose Install Sightline.', 'Click Install. Sightline gets its own window and a Start menu or shelf icon.'],
    note: 'Firefox on computers can\'t install web apps. Use Chrome or Edge, or bookmark the page.',
  },
  mac: {
    steps: ['In Safari (macOS Sonoma or later): choose File, then Add to Dock, then Add.', 'In Chrome or Edge: click the install icon at the right end of the address bar, or open the menu and choose Install Sightline.', 'Sightline opens in its own window from the Dock.'],
    note: 'Firefox on Mac can\'t install web apps. Use Safari, Chrome or Edge.',
  },
};
function showInstallSteps(kind) {
  const info = INSTALL_STEPS[kind];
  $('installSteps').replaceChildren(...info.steps.map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
  $('installNote').textContent = info.note;
}
function refreshInstall() {
  const done = isInstalled();
  $('installDone').hidden = !done;
  $('installNow').hidden = done || !installEvent;
}
if (isInstalled()) { $('installTip').hidden = true; document.querySelectorAll('.home-install').forEach(b => { b.hidden = true; }); }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; refreshInstall(); });
window.addEventListener('appinstalled', () => { installEvent = null; refreshInstall(); notice('Sightline is installed. Open it from its icon.', { tone: 'ok' }); });
$('installDevice').addEventListener('change', (e) => showInstallSteps(e.target.value));
$('installNow').addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  try { const { outcome } = await installEvent.userChoice; if (outcome === 'accepted') installEvent = null; } catch {}
  refreshInstall();
});
document.querySelectorAll('[data-install]').forEach(b => b.addEventListener('click', (e) => {
  e.preventDefault();
  const kind = deviceKind();
  $('installDevice').value = kind; showInstallSteps(kind); refreshInstall();
  open($('installDlg'));
}));
