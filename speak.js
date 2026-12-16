// Sightline speech practice: the camera checks mouth shapes (MediaPipe face landmarks and blendshapes),
// the microphone shows loudness and pitch, and speech recognition shows which words were understood.
// Everything except speech recognition runs on the phone; nothing is recorded or saved but the scores.
import {
  MOUTH_SHAPES, mouthFeatures, mouthScore, HoldTimer, loudnessZone, dbAbove, pitchShape, wordCheck,
  SAY_LISTS, voicing, mergeSettings,
} from './core.js';

const $ = id => document.getElementById(id);
const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const PROGRESS_KEY = 'echolens.speak';
const canVibrate = typeof navigator.vibrate === 'function';
const buzz = p => { if (canVibrate) navigator.vibrate(p); };

// the app's look (colors, bold) follows the main app's settings
const appS = mergeSettings((() => { try { return JSON.parse(localStorage.getItem('echolens.settings')); } catch { return null; } })());
document.body.dataset.theme = appS.theme;

function loadProgress() { try { return { shapes: {}, say: {}, rising: 0, ...JSON.parse(localStorage.getItem(PROGRESS_KEY)) }; } catch { return { shapes: {}, say: {}, rising: 0 }; } }
let progress = loadProgress();
function saveProgress() { try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* full or private */ } renderProgress(); }
function renderProgress() {
  const ul = $('progress');
  ul.textContent = '';
  const add = t => { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); };
  const shapes = Object.entries(progress.shapes);
  if (shapes.length) add('Mouth shapes held: ' + shapes.map(([id, n]) => `${MOUTH_SHAPES.find(s => s.id === id)?.sound.replace(/\s+/g, '/') || id} ×${n}`).join(', '));
  const said = Object.entries(progress.say);
  if (said.length) {
    const full = said.filter(([, s]) => s >= 1).length;
    add(`Said and understood: ${full} of ${said.length} things you tried fully understood`);
  }
  if (progress.rising) add(`Questions where your voice went up: ${progress.rising}`);
  if (!ul.children.length) add('Nothing yet. Every shape you hold and every phrase understood is counted here.');
}

// ---------- tabs ----------
let tab = 'mouth';
function showTab(t) {
  tab = t;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.tab === t)));
  for (const k of ['mouth', 'voice', 'say']) $('tab-' + k).hidden = k !== t;
}
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- 1. mouth shapes ----------
let shape = MOUTH_SHAPES[0];
const hold = new HoldTimer(1000, 0.8);
for (const s of MOUTH_SHAPES) {
  const b = document.createElement('button');
  b.setAttribute('role', 'radio');
  b.dataset.shape = s.id;
  b.textContent = s.sound.replace(/\s+/g, ' / ');
  b.addEventListener('click', () => pickShape(s.id));
  $('shapePicks').appendChild(b);
}
function pickShape(id) {
  shape = MOUTH_SHAPES.find(s => s.id === id) || MOUTH_SHAPES[0];
  document.querySelectorAll('#shapePicks button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.shape === shape.id)));
  $('shapeSound').textContent = shape.sound;
  $('shapeExample').textContent = `as in ${shape.example}`;
  $('shapeTip').textContent = shape.tip;
  $('shapeDone').textContent = '';
  hold.reset();
}
pickShape('ah');

let face = null, faceState = 'idle', camStream = null, lastVideoTime = -1, lastLandmarks = null;
async function loadFace() {
  if (face || faceState === 'loading') return;
  faceState = 'loading';
  $('speakStatus').textContent = 'Loading the face model (about 4 MB, once)…';
  try {
    const { FaceLandmarker, FilesetResolver } = await import(`${VISION}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
    face = await FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' },
      runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
    });
    faceState = 'ready';
    $('speakStatus').textContent = '';
  } catch {
    faceState = 'failed';
    $('speakStatus').textContent = 'The face model couldn\'t load. Check the internet connection and try again.';
  }
}
$('camBtn').addEventListener('click', async () => {
  if (camStream) { stopCam(); return; }
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  } catch {
    $('speakStatus').textContent = 'The camera is blocked or busy. Allow it for this site and try again.';
    return;
  }
  const v = $('cam');
  v.srcObject = camStream;
  await v.play().catch(() => {});
  $('camOff').hidden = true;
  $('camBtn').textContent = 'Turn off the camera';
  loadFace();
  requestAnimationFrame(faceLoop);
});
function stopCam() {
  for (const t of camStream.getTracks()) t.stop();
  camStream = null;
  $('cam').srcObject = null;
  $('camOff').hidden = false;
  $('camBtn').textContent = 'Turn on the camera';
}
function faceLoop() {
  if (!camStream) return;
  const v = $('cam');
  if (face && v.readyState >= 2 && v.currentTime !== lastVideoTime) {
    lastVideoTime = v.currentTime;
    try {
      const r = face.detectForVideo(v, performance.now());
      if (r.faceBlendshapes && r.faceBlendshapes[0]) {
        const map = {};
        for (const c of r.faceBlendshapes[0].categories) map[c.categoryName] = c.score;
        lastLandmarks = r.faceLandmarks && r.faceLandmarks[0];
        onFace(map);
      } else { lastLandmarks = null; onFace(null); }
    } catch { /* a frame the model couldn't use */ }
  }
  drawLips();
  requestAnimationFrame(faceLoop);
}
// What the camera saw: score against the target, feedback, and a buzz when it's held.
function onFace(blendshapes, t = performance.now()) {
  if (!blendshapes) { $('matchWords').textContent = 'Can\'t see your face. Hold the phone in front of you, in good light.'; $('matchFill').style.width = '0'; hold.reset(); return null; }
  const r = mouthScore(mouthFeatures(blendshapes), shape);
  state.lastScore = r.score;
  $('matchFill').style.width = Math.round(r.score * 100) + '%';
  $('matchFill').className = r.score >= 0.8 ? 'good' : r.score >= 0.5 ? 'near' : '';
  $('matchWords').textContent = r.score >= 0.8
    ? (hold.done ? 'Held. Well done.' : `Right shape. Hold it… ${Math.round(hold.progress(t) * 100)}%`)
    : r.fix ? `Almost: ${r.fix}` : '—';
  if (hold.push(r.score, t)) {
    buzz([60, 40, 60]);
    progress.shapes[shape.id] = (progress.shapes[shape.id] || 0) + 1;
    saveProgress();
    $('shapeDone').textContent = `Well done: "${shape.sound}" held. Try saying it out loud with the same shape, then pick another sound.`;
    $('matchWords').textContent = 'Held. Well done.';
  }
  return r;
}
// The lip outline from the face model, mirrored like the video, green when the shape is right.
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
function drawLips() {
  const c = $('lips'), v = $('cam');
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * 2) { c.width = w * 2; c.height = h * 2; }
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (!lastLandmarks || !v.videoWidth) return;
  // the video is shown with object-fit: cover, mirrored
  const vw = v.videoWidth, vh = v.videoHeight, sc = Math.max(c.width / vw, c.height / vh);
  const ox = (c.width - vw * sc) / 2, oy = (c.height - vh * sc) / 2;
  const P = i => [c.width - (ox + lastLandmarks[i].x * vw * sc), oy + lastLandmarks[i].y * vh * sc];
  g.lineWidth = 5;
  g.strokeStyle = (state.lastScore || 0) >= 0.8 ? '#3ccf6e' : '#f5c518';
  for (const ring of [LIPS, LIPS_IN]) {
    g.beginPath();
    ring.forEach((i, k) => { const [x, y] = P(i); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    g.stroke();
  }
}

// ---------- 2. voice ----------
const state = { floor: 0.004, pitches: [], line: [], lastVoiced: 0, lastScore: 0, segment: [] };
let audio = null;
$('micBtn').addEventListener('click', async () => {
  if (audio) { micOff(); return; }
  await micOn();
});
async function micOn() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch { $('speakStatus').textContent = 'The microphone is blocked or busy. Allow it for this site and try again.'; return false; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  proc.onaudioprocess = ev => {
    const x = ev.inputBuffer.getChannelData(0);
    let s = 0;
    for (let i = 0; i < x.length; i++) s += x[i] * x[i];
    const rms = Math.sqrt(s / x.length);
    const v = rms > state.floor * 3 ? voicing(x, ctx.sampleRate) : null;
    onVoice(rms, v && v.voiced ? v.pitch : 0);
  };
  src.connect(proc); proc.connect(ctx.destination);
  audio = { ctx, stream, proc };
  $('micBtn').textContent = 'Turn off the microphone';
  return true;
}
function micOff() {
  if (!audio) return;
  audio.proc.disconnect();
  for (const t of audio.stream.getTracks()) t.stop();
  audio.ctx.close().catch(() => {});
  audio = null;
  $('micBtn').textContent = 'Turn on the microphone';
}
// One block (~40 ms): loudness band, pitch line, and the shape of each finished phrase.
function onVoice(rms, pitch, t = performance.now()) {
  state.floor = rms < state.floor ? state.floor * 0.8 + rms * 0.2 : state.floor * 0.998 + rms * 0.002;
  const db = dbAbove(rms, state.floor);
  const z = loudnessZone(db);
  $('loudNeedle').style.left = Math.max(0, Math.min(100, db / 45 * 100)) + '%';
  $('loudWords').textContent = z.words;
  $('loudWords').dataset.zone = z.zone;
  if (pitch) {
    state.line.push({ t, hz: pitch });
    state.segment.push({ t, hz: pitch });
    state.lastVoiced = t;
    if ($('feelVoice').checked) buzz(35);
  }
  while (state.line.length && t - state.line[0].t > 5000) state.line.shift();
  // a pause after speaking ends the phrase: what did the pitch do?
  if (state.segment.length && t - state.lastVoiced > 600) {
    const ps = pitchShape(state.segment);
    state.segment = [];
    if (ps) {
      state.lastShape = ps;
      $('pitchWords').textContent = ps.shape === 'rising' ? 'Your voice went up at the end, like a question.'
        : ps.shape === 'falling' ? 'Your voice came down at the end, like a statement.'
          : 'Your voice stayed level. Try going up for a question, or down to finish a sentence.';
    }
  }
  drawPitch(t);
}
function drawPitch(now) {
  const c = $('pitchLine');
  const w = c.clientWidth, h = c.clientHeight;
  if (!w) return;
  if (c.width !== w * 2) { c.width = w * 2; c.height = h * 2; }
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  const css = getComputedStyle(document.body);
  g.strokeStyle = css.getPropertyValue('--line'); g.lineWidth = 2;
  for (const hz of [100, 200, 300]) { const y = yOf(hz, c.height); g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke(); }
  g.fillStyle = css.getPropertyValue('--accent');
  for (const p of state.line) {
    const x = c.width - (now - p.t) / 5000 * c.width;
    g.beginPath(); g.arc(x, yOf(p.hz, c.height), 5, 0, Math.PI * 2); g.fill();
  }
}
function yOf(hz, h) { const s = 12 * Math.log2(Math.max(70, Math.min(400, hz)) / 70); return h - s / 30 * h; }

// ---------- 3. say it ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let list = SAY_LISTS[0], item = 0, recog = null;
for (const l of SAY_LISTS) { const o = document.createElement('option'); o.value = l.id; o.textContent = l.title; $('sayList').appendChild(o); }
$('sayList').addEventListener('change', () => { list = SAY_LISTS.find(l => l.id === $('sayList').value); item = 0; showItem(); });
$('sayPrev').addEventListener('click', () => { item = (item - 1 + list.items.length) % list.items.length; showItem(); });
$('sayNext').addEventListener('click', () => { item = (item + 1) % list.items.length; showItem(); });
function target() { const t = list.items[item]; return t === 'My name is' ? `My name is ${appS.names[0] || 'Sam'}` : t; }
function showItem() {
  $('sayTarget').textContent = target();
  $('sayHeard').textContent = '—';
  $('sayResult').textContent = '';
  $('sayPitch').textContent = '';
}
showItem();
$('sayBtn').addEventListener('click', async () => {
  if (recog) { recog.stop(); return; }
  if (!SR) { $('sayResult').textContent = 'This browser can\'t turn speech into text. Use Chrome on Android or Safari on iPhone.'; return; }
  if (!audio) await micOn(); // for the pitch shape of what you say
  state.segment = []; state.lastShape = null;
  const r = new SR();
  r.lang = appS.language; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let finalText = '';
  r.onresult = e => {
    let text = '';
    for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = text; }
    $('sayHeard').textContent = text;
  };
  r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') $('sayResult').textContent = `Speech service problem (${e.error}). Try again.`; };
  r.onend = () => { recog = null; $('sayBtn').textContent = 'Say it'; onHeard(finalText || $('sayHeard').textContent.replace(/^—$/, '')); };
  try { r.start(); } catch { return; }
  recog = r;
  $('sayBtn').textContent = 'Listening… tap when done';
  $('sayHeard').textContent = '…';
});
// What the phone understood: each word green (understood) or marked (not understood).
function onHeard(text) {
  const goal = target();
  if (!text || !text.trim()) { $('sayHeard').textContent = '—'; $('sayResult').textContent = 'Nothing was understood. Try a little louder and closer to the phone.'; return null; }
  const r = wordCheck(goal, text);
  $('sayHeard').textContent = text;
  const out = $('sayResult');
  out.textContent = '';
  for (const w of r.words) {
    const s = document.createElement('span');
    s.className = w.ok ? 'w-ok' : 'w-miss';
    s.textContent = w.word + ' ';
    if (!w.ok) s.setAttribute('aria-label', `${w.word}, not understood`);
    out.appendChild(s);
  }
  const msg = document.createElement('strong');
  msg.textContent = r.score >= 1 ? ' All understood.' : r.score >= 0.5 ? ' Mostly understood. Say the marked words again, slowly.' : ' Not understood yet. Slow down, open your mouth more, use more breath.';
  out.appendChild(msg);
  if (r.score >= 1) buzz([60, 40, 60]);
  progress.say[goal] = Math.max(progress.say[goal] || 0, r.score);
  // questions: did the voice go up?
  const ps = state.lastShape || pitchShape(state.segment);
  if (/\?$/.test(goal) && ps) {
    $('sayPitch').textContent = ps.shape === 'rising' ? 'And your voice went up at the end, like a question. Good.' : 'Your voice didn\'t go up at the end. For a question, lift your voice on the last word.';
    if (ps.shape === 'rising') progress.rising++;
  }
  saveProgress();
  return r;
}

renderProgress();
// test hooks
window.__speak = { onFace, onVoice, onHeard, pickShape, showTab, get state() { return state; }, get progress() { return progress; }, micOn };
