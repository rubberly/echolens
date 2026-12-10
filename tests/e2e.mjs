// End-to-end check of EchoLens in real Chrome, phone-sized, with a fake microphone.
// Usage: node tests/e2e.mjs   (screenshots go to test-output/)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test-output');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = process.env.BASE_URL || `http://localhost:${server.address().port}/`;  // BASE_URL tests a deployed copy

const results = [];
function check(name, ok, info = '') { results.push({ name, ok: !!ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});

async function phonePage(width = 390, height = 844, { clear = true } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await ctx.overridePermissions(BASE, ['microphone']);
  page.errors = errors;
  page.ctx = ctx;
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const visible = (page, sel) => page.$eval(sel, el => !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden').catch(() => false);
const noise = e => /favicon|net::ERR|TensorFlow Lite|XNNPACK/i.test(e);
const text = (page, sel) => page.$eval(sel, el => el.textContent.trim()).catch(() => '');

// ---------- 1. First run: welcome ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  check('welcome opens on first visit', await page.$eval('#welcome', d => d.open));
  await shot(page, '01-welcome');
  await page.click('#welcome [data-step="0"] [data-next]');
  check('privacy step explains captions use a speech service', /speech service/.test(await text(page, '#welcome [data-step="1"]')));
  await shot(page, '02-privacy');
  await page.click('#welcome [data-step="1"] [data-next]');
  await page.type('#welcomeName', 'Lucas, Luke');
  await page.click('#welcomeTestBuzz');
  check('test buzz explains what happened', (await text(page, '#welcomeBuzzNote')).length > 10);
  await shot(page, '03-name');
  await page.click('#welcome [data-step="2"] [data-next]');
  await shot(page, '04-mic');
  await page.click('#welcomeAllow');
  await sleep(1500);
  const st = await page.evaluate(() => ({ names: window.__echo.S.names, onboarded: window.__echo.S.onboarded, listening: window.__echo.state.listening }));
  check('names saved from welcome', JSON.stringify(st.names) === '["Lucas","Luke"]', JSON.stringify(st.names));
  check('listening starts after allowing the mic', st.listening);
  check('status says Listening', (await text(page, '#statusText')) === 'Listening', await text(page, '#statusText'));
  check('main button turns into Pause', (await text(page, '#mainLabel')) === 'Pause');

  // fake microphone plays a tone: the level meter should move
  let meter = 0;
  for (let i = 0; i < 30; i++) { await sleep(100); meter = Math.max(meter, await page.$eval('#meterFill', el => parseFloat(el.style.width) || 0)); }
  check('sound level meter reacts to the microphone', meter > 0, meter + '%');

  // sound model downloads from the CDN
  let cs = 'loading';
  for (let i = 0; i < 90 && cs === 'loading'; i++) { await sleep(1000); cs = await page.evaluate(() => window.__echo.state.classifierState); }
  check('sound alert model loads (YAMNet via MediaPipe)', cs === 'ready', cs);
  await shot(page, '05-listening');

  // simulate the classifier hearing a smoke alarm twice
  await page.evaluate(() => {
    const f = [{ categoryName: 'Smoke detector, smoke alarm', score: 0.7 }];
    window.__echo.handleCategories(f); window.__echo.handleCategories(f);
  });
  await sleep(300);
  check('smoke alarm raises an urgent alert', await visible(page, '#alert') && (await page.$eval('#alert', el => el.className)).includes('urgent'));
  check('alert is announced to screen readers (role=alert)', (await page.$eval('#alert', el => el.getAttribute('role'))) === 'alert');
  await shot(page, '06-alarm-alert');
  await page.click('#alertClose');
  check('alert can be dismissed', !(await visible(page, '#alert')));
  check('alarm is also written into the captions as [alarm]', (await page.$$eval('#lines .line.tag', els => els.map(e => e.textContent))).some(t => t.includes('[alarm]')));
  const vib = await page.evaluate(() => [window.__echo.S.alertTypes.alarm, typeof navigator.vibrate]);
  check('vibration API present for alert buzzes', vib[1] === 'function', JSON.stringify(vib));

  // ambient sounds become caption tags
  await page.evaluate(() => {
    const f = [{ categoryName: 'Laughter', score: 0.8 }];
    window.__echo.handleCategories(f); window.__echo.handleCategories(f);
  });
  await sleep(200);
  check('laughter shows as [laughter] in the captions', (await page.$$eval('#lines .line.tag', els => els.map(e => e.textContent))).some(t => t.includes('[laughter]')));

  // talking but no words: hint to move closer
  // (checked in one step: the fake microphone makes the real recognizer produce words, which hides the hint again)
  const hint = await page.evaluate(() => {
    const u = window.__echo.unclear;
    u.lastWords = 0; u.lastShown = -Infinity;
    for (let i = 0; i < 5; i++) window.__echo.handleCategories([{ categoryName: 'Speech', score: 0.9 }]);
    return { shown: !document.getElementById('unclear').hidden, wanted: window.__echo.state.recogWanted };
  });
  check('hint appears when someone talks but no words come through', hint.shown, JSON.stringify(hint));
  await shot(page, '06b-tags-and-hint');

  // feel how people talk: a strong tap for a loud word, none when the setting is off
  const feel = await page.evaluate(() => {
    const E = window.__echo, v = E.voice;
    const got = [];
    navigator.vibrate = p => { got.push(p); return true; };
    const fresh = () => { v.armed = true; v.lastTap = -Infinity; v.base = 0.04; v.floor = 0.005; E.state.voiceAt = Date.now(); E.state.alertBuzzUntil = 0; };
    E.S.voiceFeel = false; fresh(); E.feelVoice(0.3);
    const offCount = got.length;
    E.S.voiceFeel = true; fresh(); E.feelVoice(0.3);
    const dot = document.getElementById('voiceDot').className;
    E.state.voiceAt = 0; fresh(); E.state.voiceAt = 0; E.feelVoice(0.3);   // nobody talking: no tap
    E.S.voiceFeel = false;
    return { offCount, got, dot };
  });
  check('voice taps are off unless you turn them on', feel.offCount === 0, JSON.stringify(feel));
  check('a loud word gives one strong tap and lights the voice dot', JSON.stringify(feel.got) === '[60]' && /loud/.test(feel.dot), JSON.stringify(feel));

  // captions: simulate recognizer output
  await page.evaluate(() => {
    window.__echo.onInterim('hey lucas');
    window.__echo.onFinal('hey Lucas, dinner is ready', 0.92);
    window.__echo.onFinal('can you set the table', 0.5);
  });
  await sleep(400);
  const lines = await page.$$eval('#lines .line:not(.tag) .txt', els => els.map(e => e.textContent));
  check('final captions appear as lines', lines.includes('Hey Lucas, dinner is ready'), JSON.stringify(lines));
  check('your name is highlighted', (await page.$$eval('.name-hit', els => els.map(e => e.textContent))).some(t => /Lucas/.test(t)));
  check('name alert fired', /Someone said/.test(await text(page, '#alertTitle')));
  // (the fake microphone can make the real recognizer add its own lines, so check the two we added)
  const unsure = await page.$$eval('#lines .line:not(.tag)', els => els.map(e => [e.querySelector('.txt').textContent, e.classList.contains('unsure')]));
  check('low-confidence line is marked "may be wrong", the sure one is not',
    unsure.some(([t, u]) => t === 'Can you set the table' && u) && unsure.some(([t, u]) => t === 'Hey Lucas, dinner is ready' && !u), JSON.stringify(unsure));
  await shot(page, '07-captions');

  // pause
  await page.click('#mainBtn');
  await sleep(300);
  check('Pause stops listening', !(await page.evaluate(() => window.__echo.state.listening)));
  check('Pause releases the microphone', await page.evaluate(() => window.__echo.state.audio === null));
  check('status says Paused', (await text(page, '#statusText')) === 'Paused');

  // speech errors give friendly text
  await page.evaluate(() => window.__echo.handleSpeechError('not-allowed'));
  check('mic-blocked error explains what to do', /microphone is blocked/.test(await text(page, '#noticeText')));
  await page.click('#noticeClose');

  check('no JavaScript errors (welcome + listening)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 2. Demo ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.click('#demoFromWelcome');
  await sleep(6200);
  check('demo shows captions without a microphone', (await page.$$('#lines .line')).length >= 2);
  check('demo doorbell alert shows', /door/i.test(await text(page, '#alertTitle')));
  await shot(page, '08-demo-doorbell');
  await sleep(4600);
  check('demo name alert uses "Alex" when no name is set', /Alex/.test(await text(page, '#alertTitle')), await text(page, '#alertTitle'));
  await sleep(2000);
  check('demo marks the called-out line as "said loudly"', /said loudly/.test(await text(page, '#lines .line.loud')));
  check('demo marks the aside as "said quietly"', /said quietly/.test(await text(page, '#lines .line.quiet')));
  check('demo writes [laughter] into the captions',/\[laughter\]/.test(await text(page, '#lines')));
  await sleep(6000);
  check('demo ends with an invitation to start', /demo/.test(await text(page, '#noticeText')) && await visible(page, '#noticeAction'));
  check('demo did not save "Alex" as your name', (await page.evaluate(() => JSON.stringify(window.__echo.S.names))) === '[]');
  check('demo never turned on the microphone', await page.evaluate(() => window.__echo.state.audio === null && !window.__echo.state.listening));
  await shot(page, '09-demo-end');
  check('no JavaScript errors (demo)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 3. Settings, reply, show card, history, persistence ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true })));
  await page.reload({ waitUntil: 'networkidle0' });

  await page.click('#settingsBtn');
  await sleep(300);
  check('settings opens', await page.$eval('#settings', d => d.open));
  await shot(page, '10-settings');
  await page.$eval('#sizeRange', el => { el.value = '44'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('[data-theme-pick="contrast"]');
  await page.$eval('#namesInput', el => { el.value = 'Maya'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.$eval('#optHistory', el => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  check('high contrast theme applies', (await page.$eval('body', b => b.dataset.theme)) === 'contrast');
  await shot(page, '11-settings-contrast');
  await page.click('#settings [data-close]');

  await page.reload({ waitUntil: 'networkidle0' });
  const s = await page.evaluate(() => window.__echo.S);
  check('settings survive a reload', s.textSize === 44 && s.theme === 'contrast' && s.names[0] === 'Maya' && s.saveHistory, JSON.stringify({ t: s.textSize, th: s.theme, n: s.names }));
  check('welcome does not show again after setup', !(await page.$eval('#welcome', d => d.open)));

  // history: listen, get captions, pause
  await page.click('#mainBtn');
  await sleep(800);
  await page.evaluate(() => { window.__echo.onFinal('Maya, your table is ready', 0.95); window.__echo.onFinal('Follow me please', 0.95); });
  await page.click('#mainBtn');
  await sleep(300);
  await page.click('#historyBtn');
  await sleep(300);
  check('conversation saved to history when turned on', (await page.$$('#historyList .hist-item')).length === 1);
  await shot(page, '12-history');
  await page.click('#history [data-close]');

  // reply + show big
  await page.click('#replyBtn');
  await sleep(200);
  await page.click('#phrases button:nth-child(1)');
  check('quick phrase fills the reply box', (await page.$eval('#replyText', t => t.value)) === 'Could you say that again?');
  await shot(page, '13-reply');
  await page.click('#bigBtn');
  await sleep(300);
  check('"Show it big" opens a full-screen card', await page.$eval('#show', d => d.open) && (await text(page, '#showText')) === 'Could you say that again?');
  await page.click('#flipBtn');
  check('flip rotates the card for the other person', await page.$eval('#showInner', el => el.classList.contains('flipped')));
  await shot(page, '14-show-big');
  await page.click('#show [data-close]');
  check('your reply appears in the captions as "You"', (await page.$$('#lines .line.you')).length === 1);

  // ready-made cards
  await page.click('#replyBtn');
  await sleep(200);
  await page.click('#cards button:nth-child(3)');
  await sleep(200);
  check('"I lip-read" card shows full screen', await page.$eval('#show', d => d.open) && /lip-read/.test(await text(page, '#showText')));
  await shot(page, '14b-card');
  await page.click('#show [data-close]');

  // face to face
  await page.click('#f2fBtn');
  await sleep(900);
  check('face-to-face screen opens and starts listening', await page.$eval('#f2f', d => d.open) && await page.evaluate(() => window.__echo.state.listening));
  await page.evaluate(() => window.__echo.onFinal('Nice to meet you', 0.95));
  await sleep(200);
  check('their words show on your half', /Nice to meet you/.test(await text(page, '#f2fCaps')));
  await page.type('#f2fInput', 'Nice to meet you too');
  await page.keyboard.press('Enter');
  await sleep(200);
  check('your typed reply shows on their (upside-down) half', (await text(page, '#f2fMine')) === 'Nice to meet you too');
  check('their half is rotated to face them', (await page.$eval('.f2f-them', el => getComputedStyle(el).transform)) !== 'none');
  await shot(page, '14c-face-to-face');
  await page.click('#f2f .f2f-bar [data-close]');
  await page.click('#mainBtn');
  await sleep(200);

  // lip-reading mode
  await page.click('#lipBtn');
  await sleep(900);
  check('lip-reading mode opens and starts listening', await page.$eval('#lip', d => d.open) && await page.evaluate(() => window.__echo.state.lipMode && window.__echo.state.listening));
  const lipFeel = await page.evaluate(() => {
    const E = window.__echo, v = E.voice;
    const got = [];
    navigator.vibrate = p => { got.push(p); return true; };
    const rate = 48000, n = 2048;
    const vowel = new Float32Array(n), hiss = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      vowel[i] = 0.3 * Math.sin(2 * Math.PI * 140 * t) + 0.15 * Math.sin(2 * Math.PI * 280 * t);
      hiss[i] = (Math.random() - 0.5) * 0.4;
    }
    v.base = 0.04; v.floor = 0.005; E.state.voiceAt = Date.now(); E.state.alertBuzzUntil = 0; E.state.buzzing = false;
    E.feelVoice(0.1, vowel, rate);
    const ringOn = document.getElementById('lipRing').className;
    const afterVowel = got.length;
    E.feelVoice(0.1, hiss, rate);
    return { got, afterVowel, ringOn, ringOff: document.getElementById('lipRing').className, state: document.getElementById('lipState').textContent };
  });
  check('a voiced sound buzzes and lights the circle', lipFeel.afterVowel === 1 && Array.isArray(lipFeel.got[0]) && lipFeel.ringOn !== '', JSON.stringify(lipFeel));
  check('hiss (s, f, t) stops the buzz', lipFeel.got[1] === 0 && lipFeel.ringOff === '' && lipFeel.state === 'Pause', JSON.stringify(lipFeel));
  await page.evaluate(() => window.__echo.onFinal('Where is the train station?', 0.95));
  await sleep(100);
  check('captions stay hidden while you lip-read', !(await visible(page, '#lipReveal')));
  await shot(page, '14d-lip-reading');
  await page.click('#lipPeek');
  await sleep(100);
  check('"What did they say?" shows the words', /train station/.test(await text(page, '#lipReveal')) && await visible(page, '#lipScore'));
  await shot(page, '14e-lip-peek');
  await page.click('#lipGot');
  check('you can score yourself to track practice', /1 of 1/.test(await text(page, '#lipTally')), await text(page, '#lipTally'));
  await page.click('#lip [data-close]');
  await sleep(100); // the dialog's close event is queued
  check('closing lip-reading mode stops its buzzing', await page.evaluate(() => !window.__echo.state.lipMode));
  await page.click('#mainBtn');
  await sleep(200);

  // clear needs two taps
  await page.click('#clearBtn');
  check('Clear asks for a second tap', (await page.$$('#lines .line')).length > 0 && /Tap again/.test(await text(page, '#clearBtn')));
  await page.click('#clearBtn');
  check('second tap clears the captions', (await page.$$('#lines .line')).length === 0);

  // erase everything needs two taps
  await page.click('#settingsBtn');
  await sleep(200);
  await page.click('#eraseAll');
  check('erase asks for a second tap', /Tap again/.test(await text(page, '#eraseAll')));
  await page.click('#eraseAll');
  await sleep(200);
  const after = await page.evaluate(() => ({ h: localStorage.getItem('echolens.history'), s: window.__echo.S }));
  check('erase removes history and resets settings', after.h === null && after.s.theme === 'dark' && after.s.names.length === 0);
  check('no JavaScript errors (settings/reply/history)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 3b. Training lab: teach the lip-reading buzz conversation vs other noise ----------
// Made-up audio, run inside the page: syllables of a wandering-pitch voice vs a steady hum, hiss and clinks.
function makeAudio(kind, seconds, s) {
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rate = 48000, n = Math.round(seconds * rate), out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let x = (R() - 0.5) * 0.004;
    if (kind === 'talk') {
      const syl = Math.floor(t / 0.26), inSyl = (t % 0.26) < 0.17;
      const f0 = 150 + 50 * Math.sin(syl * 1.7) + 20 * Math.sin(t * 9);
      phase += 2 * Math.PI * f0 / rate;
      if (inSyl) {
        const env = Math.sin(Math.PI * (t % 0.26) / 0.17) * (0.5 + 0.5 * Math.abs(Math.sin(syl * 2.3)));
        x += env * (0.12 * Math.sin(phase) + 0.06 * Math.sin(2 * phase) + 0.03 * Math.sin(3 * phase));
      }
    } else if (kind === 'hum') { phase += 2 * Math.PI * 220 / rate; x += 0.1 * Math.sin(phase) + 0.05 * Math.sin(2 * phase); }
    else if (kind === 'noise') x += (R() - 0.5) * 0.15;
    else if (kind === 'clinks') { if ((t % 0.7) < 0.02) x += (R() - 0.5) * 0.6; }
    out[i] = x;
  }
  return out;
}
{
  const page = await phonePage();
  await page.goto(BASE + 'lab.html', { waitUntil: 'networkidle0' });
  check('training lab page opens', await page.evaluate(() => !!window.__lab && document.title.includes('training')));
  check('Train is off until there are recordings', await page.$eval('#trainBtn', b => b.disabled));
  await shot(page, '20-lab-empty');

  // a real 8-second recording through the (fake) microphone
  await page.click('#recTalk');
  await sleep(9500);
  check('recording talking saves an example', /Talking: 1/.test(await text(page, '#counts')), await text(page, '#counts'));

  // plenty of made-up examples, measured with the same code the lab uses
  await page.evaluate(`window.makeAudio = ${makeAudio.toString()}`);
  await page.evaluate(async () => {
    const { VoiceFeatures } = await import('./core.js');
    const rows = (kind, seed) => {
      const a = window.makeAudio(kind, 4, seed), vf = new VoiceFeatures(), out = [];
      for (let i = 0; i + 2048 <= a.length; i += 2048) out.push(vf.push(a.subarray(i, i + 2048), 48000));
      return out.slice(12);
    };
    const recs = [];
    let seed = 101;
    for (let k = 0; k < 5; k++) {
      recs.push({ id: seed, talk: true, kind: 'One person, close', at: Date.now(), rows: rows('talk', seed++) });
      for (const kind of ['hum', 'noise', 'clinks']) recs.push({ id: seed, talk: false, kind, at: Date.now(), rows: rows(kind, seed++) });
    }
    localStorage.setItem('echolens.lab.recs', JSON.stringify(recs));
  });
  await page.reload({ waitUntil: 'networkidle0' });
  check('lab remembers recordings after a reload', /Talking: 5/.test(await text(page, '#counts')), await text(page, '#counts'));
  await page.click('#trainBtn');
  await sleep(1500);
  const acc = parseInt(await text(page, '#rAcc'), 10), fb = parseInt(await text(page, '#rFalse'), 10);
  check('training scores itself on recordings it did not learn from', /didn't learn from/.test(await text(page, '#testedOn')), await text(page, '#testedOn'));
  check('trained model tells talk from noise (85%+ right)', acc >= 85, `${acc}% right, ${fb}% false buzz`);
  check('trained model rarely buzzes for noise (10% or less)', fb <= 10, `${fb}%`);
  await shot(page, '21-lab-trained');
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const labAxe = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }))
    .violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in the training lab', labAxe.length === 0, labAxe.join(' | '));

  // live: talk makes it buzz, a steady hum (fan, held music note) doesn't
  await page.evaluate(`window.makeAudio = ${makeAudio.toString()}`); // the reload above cleared it
  const live = await page.evaluate(() => {
    const lab = window.__lab, ring = document.getElementById('ring');
    const run = (kind, seed) => {
      const a = window.makeAudio(kind, 3, seed);
      let on = 0, blocks = 0;
      for (let i = 0; i + 2048 <= a.length; i += 2048) { lab.onBlock(a.subarray(i, i + 2048), 48000); blocks++; if (blocks > 20 && ring.className) on++; }
      return Math.round(on / (blocks - 20) * 100);
    };
    return { talk: run('talk', 901), hum: run('hum', 902), noise: run('noise', 903) };
  });
  check('live: the circle follows talking', live.talk >= 30, JSON.stringify(live));
  check('live: the circle stays still for hum and noise', live.hum <= 5 && live.noise <= 5, JSON.stringify(live));

  await page.click('#useIt');
  const used = await page.evaluate(() => JSON.parse(localStorage.getItem('echolens.voiceModel')));
  check('"Use this training" hands the model to the app', used && used.w && used.w.length === 8);

  // the app's lip-reading mode now uses it
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const d = document.getElementById('welcome'); if (d.open) d.close(); });
  await page.evaluate(`window.makeAudio = ${makeAudio.toString()}`);
  await page.evaluate(() => window.__echo.openLip());
  await sleep(800);
  check('lip-reading mode says it uses your training', await visible(page, '#lipModelNote'));
  const appFeel = await page.evaluate(() => {
    const E = window.__echo;
    const run = (kind, seed) => {
      const got = [];
      navigator.vibrate = p => { if (Array.isArray(p)) got.push(p); return true; };
      E.state.alertBuzzUntil = 0;
      const a = window.makeAudio(kind, 3, seed);
      let k = 0;
      for (let i = 0; i + 2048 <= a.length; i += 2048) {
        const b = a.subarray(i, i + 2048);
        let s = 0; for (let j = 0; j < b.length; j++) s += b[j] * b[j];
        E.feelVoice(Math.sqrt(s / b.length), b, 48000);
        if (++k === 20) got.length = 0; // count after the first ~0.9 s, once the previous sound has passed
      }
      return got.length;
    };
    return { talk: run('talk', 911), hum: run('hum', 912), clinks: run('clinks', 913) };
  });
  check('trained lip-reading buzzes with talking', appFeel.talk >= 10, JSON.stringify(appFeel));
  check('trained lip-reading does not buzz for hum or clinks', appFeel.hum === 0 && appFeel.clinks <= 1, JSON.stringify(appFeel));
  check('no JavaScript errors (lab)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 4. Layout: small phone, light theme, no sideways scrolling ----------
for (const [w, h, theme] of [[320, 640, 'light'], [390, 844, 'dark'], [768, 1024, 'light']]) {
  const page = await phonePage(w, h);
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate((theme) => {
    localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, theme, names: ['Sam'] }));
  }, theme);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    for (let i = 0; i < 8; i++) window.__echo.onFinal(`This is caption line number ${i + 1}, a fairly long sentence to wrap.`, 0.9);
  });
  await sleep(200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`no sideways scroll at ${w}px (${theme})`, !overflow);
  const btn = await page.$eval('#mainBtn', b => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, bottom: r.bottom }; });
  check(`Start button is big and on screen at ${w}px`, btn.h >= 56 && btn.w >= 90 && btn.bottom <= h, JSON.stringify(btn));
  const small = await page.$$eval('button', bs => bs.filter(b => b.offsetParent && !b.closest('dialog:not([open])'))
    .map(b => ({ id: b.id || b.className, r: b.getBoundingClientRect() })).filter(({ r }) => r.width && (r.width < 40 || r.height < 36))
    .map(({ id, r }) => `${id} ${Math.round(r.width)}x${Math.round(r.height)}`));
  check(`all visible buttons are easy to tap at ${w}px`, small.length === 0, small.join(', '));
  check(`latest caption is scrolled into view at ${w}px`, await page.$eval('#captions', c => c.scrollHeight - c.scrollTop - c.clientHeight < 5));
  await shot(page, `15-layout-${w}-${theme}`);
  await page.ctx.close();
}

// ---------- 5. Accessibility audit (axe-core) ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const d = document.getElementById('welcome'); if (d.open) d.close(); });
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  for (const theme of ['dark', 'light', 'contrast']) {
    const v = await page.evaluate(async (theme) => {
      document.body.dataset.theme = theme;
      window.__echo.onFinal('Accessibility check line', 0.5);
      await new Promise(r => setTimeout(r, 600));
      const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
      return r.violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 2).map(n => n.target.join(' ') + ' [' + (n.any[0] && n.any[0].message || '').slice(0, 140) + ']').join(', ')}`);
    }, theme);
    check(`no WCAG AA problems found by axe (${theme})`, v.length === 0, v.join(' | '));
  }
  for (const id of ['settings', 'reply', 'history', 'welcome', 'f2f', 'show', 'lip']) {
    const v = await page.evaluate(async (id) => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      document.body.dataset.theme = 'dark';
      document.getElementById(id).showModal();
      if (id === 'settings') document.getElementById('settingsBtn').click();
      const r = await window.axe.run(document.getElementById(id), { runOnly: ['wcag2a', 'wcag2aa'] });
      return r.violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`);
    }, id);
    check(`no WCAG AA problems in ${id} screen`, v.length === 0, v.join(' | '));
  }
  await page.ctx.close();
}

// ---------- 6. Works offline after first visit (service worker) ----------
{
  const page = await phonePage();
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  await page.setOfflineMode(true);
  let ok = false;
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    ok = await page.evaluate(() => !!window.__echo && !!document.getElementById('mainBtn'));
  } catch (e) { ok = false; }
  check('app opens with no internet after the first visit', ok);
  await page.setOfflineMode(false);
  const manifest = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  check('install manifest has 192 and 512 icons', manifest.icons.some(i => i.sizes === '192x192') && manifest.icons.some(i => i.sizes === '512x512'));
  await page.ctx.close();
}

await browser.close();
server.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
