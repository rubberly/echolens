// End-to-end check of Sightline in real Chrome, phone-sized, with a fake microphone.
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
  if (!phonePage.privateDefault) await page.evaluateOnNewDocument(() => { window.__echoOnlineCaptions = true; }); // most tests use a pretend online speech service
  page.errors = errors;
  page.ctx = ctx;
  // The product site's training file is pretend in every test (the real one changes when the lab sends),
  // so tests know what the app will use. A test can answer other requests itself with page.fake.
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (page.fake && page.fake(req)) return;
    if (req.url().includes('/voice-model.json')) return req.respond({ status: 200, contentType: 'application/json', body: '{"version":0}' });
    req.continue();
  });
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const visible = (page, sel) => page.$eval(sel, el => !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden').catch(() => false);
const noise = e => /favicon|net::ERR|TensorFlow Lite|XNNPACK|Blocked call to navigator.vibrate/i.test(e);
const text = (page, sel) => page.$eval(sel, el => el.textContent.trim()).catch(() => '');

// ----- the training lab is behind a password, and sends to GitHub by itself: both are faked here -----
// A real locked key (same method as the lab), so opening it with the password is tested for real.
const LAB_PASSWORD = 'testhost';
async function lockForTest(token, password, rounds = 600000) {
  const { subtle } = globalThis.crypto;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token));
  const b = x => Buffer.from(x).toString('base64');
  return { version: 1, kdf: 'PBKDF2-SHA256', rounds, salt: b(salt), iv: b(iv), data: b(data) };
}
const TEST_KEYBOX = JSON.stringify(await lockForTest('test-token', LAB_PASSWORD));
// A phone page whose GitHub and product-site files are pretend. page.gh holds the files GitHub has
// ({ path: { content, sha } }) and every write; the site serves what GitHub has (as Pages would).
async function labPage({ keyBox = TEST_KEYBOX, unlocked = true } = {}) {
  const page = await phonePage();
  const gh = { files: {}, writes: [], n: 0 };
  if (keyBox) gh.files['lab-key.json'] = { content: keyBox, sha: 'k0' };
  page.gh = gh;
  page.fake = req => {
    const url = req.url();
    if (url.startsWith('https://api.github.com/')) {
      const json = (status, body) => req.respond({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,PUT,DELETE' } });
      if (!/Bearer test-token/.test(req.headers().authorization || '')) return json(401, { message: 'Bad credentials' });
      if (url.endsWith('/repos/rubberly/echolens')) return json(200, { full_name: 'rubberly/echolens' });
      const file = decodeURIComponent(url.split('/contents/')[1] || '').split('?')[0];
      const cur = gh.files[file];
      if (req.method() === 'GET') return cur ? json(200, { sha: cur.sha }) : json(404, { message: 'Not Found' });
      if (req.method() === 'PUT') {
        const body = JSON.parse(req.postData());
        if ((body.sha || null) !== (cur ? cur.sha : null)) return json(409, { message: 'sha mismatch' });
        gh.files[file] = { content: Buffer.from(body.content, 'base64').toString('utf8'), sha: 'sha' + (++gh.n) };
        gh.writes.push({ file, hadSha: !!body.sha, branch: body.branch, message: body.message });
        return json(200, { content: { sha: gh.files[file].sha } });
      }
    }
    // these checks are about the GitHub-key lab: the site's password-only lock is left out
    if (url.split('?')[0].endsWith('/lab-lock.json')) return req.respond({ status: 404, contentType: 'text/plain', body: 'Not Found' });
    for (const f of ['lab-key.json', 'voice-model.json']) {
      if (url.includes('/' + f)) {
        const cur = gh.files[f];
        if (cur) return req.respond({ status: 200, contentType: 'application/json', body: cur.content });
        if (f === 'voice-model.json') return req.respond({ status: 200, contentType: 'application/json', body: '{"version":0}' });
        return req.respond({ status: 404, contentType: 'text/plain', body: 'Not Found' });
      }
    }
    return false;
  };
  if (unlocked) await page.evaluateOnNewDocument(pw => sessionStorage.setItem('echolens.lab.unlock', pw), LAB_PASSWORD);
  return page;
}
async function openLab(page) {
  await page.goto(BASE + 'lab.html', { waitUntil: 'networkidle0' });
  for (let i = 0; i < 40 && !(await visible(page, '#labContent')); i++) await sleep(150);
}

// ---------- 1. First run: welcome ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  check('welcome opens on first visit', await page.$eval('#welcome', d => d.open));
  await shot(page, '01-welcome');
  // install: the home page has an Install button that opens steps for this device
  await page.click('#welcome .home-ctas [data-install]');
  check('install dialog opens from the home page', await page.$eval('#installDlg', d => d.open));
  check('install shows steps for the device', (await page.$$eval('#installSteps li', l => l.length)) >= 3);
  check('install picks iPhone steps on an iPhone', await page.$eval('#installDevice', s => s.value) === 'iphone' || !/iPhone/.test(await page.evaluate(() => navigator.userAgent)));
  await page.select('#installDevice', 'computer');
  check('install steps change with the device', /Chrome or Edge/.test(await text(page, '#installSteps')));
  await page.click('#installDlg [data-close]');
  await page.click('#welcome [data-step="0"] [data-next]');
  check('privacy step explains captions stay on the phone (online only if picked)', /stay on the phone/.test(await text(page, '#welcome [data-step="1"]')));
  await shot(page, '02-privacy');
  await page.click('#welcome [data-step="1"] [data-next]');
  await page.click('#welcome [data-step="2"] [data-hearing="hoh"]');
  const hoh = await page.evaluate(() => { const S = window.__echo.S; return { hearing: S.hearing, loud: S.loudAlarm, chime: S.alertChime, size: S.textSize, note: document.querySelector('#welcome [data-hearing-note]').textContent, checked: document.querySelector('#welcome [data-hearing="hoh"]').getAttribute('aria-checked') }; });
  check('setup asks how you hear; "Hard of hearing" turns on alert sounds', hoh.hearing === 'hoh' && hoh.loud && hoh.chime && hoh.size === 26 && hoh.checked === 'true' && /chime/.test(hoh.note), JSON.stringify(hoh));
  await shot(page, '03-hearing');
  await page.click('#welcome [data-step="2"] [data-hearing="deaf"]');
  const deaf = await page.evaluate(() => { const S = window.__echo.S; return { hearing: S.hearing, loud: S.loudAlarm, chime: S.alertChime, size: S.textSize }; });
  check('"Deaf" keeps alerts silent (buzz and flash only)', deaf.hearing === 'deaf' && !deaf.loud && !deaf.chime && deaf.size === 30, JSON.stringify(deaf));
  await page.click('#welcome [data-step="2"] [data-strobe="no"]');
  const strobe = await page.evaluate(() => { const st = document.querySelector('#welcome [data-step="2"]'); return { v: window.__echo.S.strobeAlarm, urge: !st.querySelector('[data-strobe-no]').hidden, link: !!st.querySelector('[data-strobe-no] a[href*="redcross"]'), yes: !st.querySelector('[data-strobe-yes]').hidden }; });
  check('setup asks about a strobe smoke alarm; "Not yet" urges getting one', strobe.v === 'no' && strobe.urge && strobe.link && !strobe.yes, JSON.stringify(strobe));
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

  // already set up: "Set it up" on the home page still asks the setup questions; "Open the app" goes straight in
  {
    const p2 = await page.ctx.newPage();
    await p2.goto(BASE + '?nosw=1&home=1', { waitUntil: 'networkidle0' });
    await p2.click('#welcome .home-hero .home-ctas [data-next]');
    const again = await p2.evaluate(() => ({ open: document.getElementById('welcome').open, step1: !document.querySelector('#welcome [data-step="1"]').hidden }));
    check('"Set it up" asks the setup questions even after setup was done once', again.open && again.step1, JSON.stringify(again));
    await p2.goto(BASE + '?nosw=1&home=1', { waitUntil: 'networkidle0' });
    await p2.click('#welcome [data-open]');
    check('"Open the app" goes straight to captions once set up', !(await p2.$eval('#welcome', d => d.open)));
    await p2.close();
  }

  // fake microphone plays a tone: the level meter should move
  let meter = 0;
  for (let i = 0; i < 80 && !meter; i++) { await sleep(100); meter = Math.max(meter, await page.$eval('#meterFill', el => parseFloat(el.style.width) || 0)); } // up to 8 s: a slow computer starts the fake mic late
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

  // knocking: the knock check raises the door alert when the sound AI agrees, and not over talking
  const knock = await page.evaluate(() => {
    const E = window.__echo; E.alerter.lastFired = {}; E.aiRecent.length = 0; E.state.knockAt = 0;
    E.aiRecent.push({ at: Date.now(), knock: 0, speech: 0.9, music: 0 });
    E.knockHeard({ knocks: 3, strength: 8 });
    const overTalk = /door/i.test(document.getElementById('alertTitle').textContent) && !document.getElementById('alert').hidden;
    const evidenceBefore = E.doorEvidence();
    E.aiRecent.length = 0; E.aiRecent.push({ at: Date.now(), knock: 0.12, speech: 0, music: 0 });
    E.knockHeard({ knocks: 2, strength: 8 });
    return { overTalk, evidenceBefore, shown: !document.getElementById('alert').hidden, title: document.getElementById('alertTitle').textContent, evidenceAfter: E.doorEvidence() };
  });
  check('knocking raises "Someone at the door", but taps over talking do not', !knock.overTalk && knock.shown && /door/i.test(knock.title), JSON.stringify(knock));
  check('the trained layer\'s "doorbell" needs door-like sound first (no random door alerts)', !knock.evidenceBefore && knock.evidenceAfter, JSON.stringify(knock));
  await page.click('#alertClose');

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
  // how people sound, and talking speed
  const moodPace = await page.evaluate(async () => {
    const E = window.__echo;
    E.onFinal('Yay, we won, this is awesome', 0.95);
    await new Promise(r => setTimeout(r, 200));
    const tags = [...document.querySelectorAll('#lines .line .mood-tag')].map(t => t.textContent);
    const listening = E.state.listening;
    E.paceEvents.length = 0;
    for (let i = 0; i < 8; i++) E.paceEvents.push({ at: Date.now() - 8000 + i * 1000, n: 4 });
    E.renderPace();
    const fast = document.querySelector('#paceText').textContent, shown = !document.querySelector('#pace').hidden;
    E.paceEvents.length = 0; E.paceEvents.push({ at: Date.now() - 5000, n: 3 });
    E.state.heard = null; E.renderPace();
    return { tags, listening, fast, shown, paused: document.querySelector('#paceText').textContent };
  });
  check('a line that sounds happy gets a small face', moodPace.tags.some(t => /sounds happy/.test(t)), JSON.stringify(moodPace.tags));
  check('nothing makes the captions screen wider than the phone', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check('talking-speed bar shows fast, then paused', moodPace.shown && moodPace.fast === 'Talking fast' && moodPace.paused === 'No one talking', JSON.stringify(moodPace));

  // pause
  await page.click('#mainBtn');
  for (let i = 0; i < 30 && await page.evaluate(() => window.__echo.state.listening); i++) await sleep(100); // up to 3 s on a slow computer
  check('Pause stops listening', !(await page.evaluate(() => window.__echo.state.listening)));
  check('Pause releases the microphone', await page.evaluate(() => window.__echo.state.audio === null));
  check('status says Paused', (await text(page, '#statusText')) === 'Paused');

  // speech errors give friendly text
  const phr = await page.evaluate(() => { const n = document.querySelector('#noticeText'); n.textContent = ''; window.__echo.handleSpeechError('phrases-not-supported'); return { text: n.textContent, off: window.__echo.state.noPhrases }; });
  check('when the speech service refuses name hints, captions restart quietly without them (no "Captions stopped")', phr.text === '' && phr.off === true, JSON.stringify(phr));
  const sil = await page.evaluate(() => { const E = window.__echo, n = document.querySelector('#noticeText'); n.textContent = ''; E.state.micSilent = false;
    E.silentSince = Date.now() - 5000; E.micSilence(0); const said = n.textContent; E.state.micSilent = false; E.silentSince = 0; E.micSilence(0.01); document.getElementById('notice').hidden = true; return { said, reset: E.silentSince === 0 }; });
  check('a microphone that goes completely silent says so (sound alerts no longer stop without a word)', /silence|captions only/.test(sil.said) && sil.reset, JSON.stringify(sil));
  const fx = await page.evaluate(async () => { const E = window.__echo, st = E.state, was = { listening: st.listening, audio: st.audio };
    st.listening = true; st.audio = { fake: true };
    E.aiRecent.length = 0; E.knockHeard({ knocks: 4, at: 1 }); E.renderPace(); const knock = document.querySelector('#paceText').textContent; document.getElementById('alert').hidden = true;
    st.heard = null; E.renderPace(); const idle = document.querySelector('#paceText').textContent;
    for (let i = 0; i < 7; i++) E.handleCategories([{ categoryName: 'Music', score: 0.8, index: 132 }], null);
    await new Promise(r => setTimeout(r, 300)); const opened = document.getElementById('music').open;
    for (let i = 0; i < 17; i++) E.handleCategories([{ categoryName: 'Silence', score: 0.9, index: 494 }], null);
    const closed = !document.getElementById('music').open; st.listening = was.listening; st.audio = was.audio; st.heard = null; E.renderPace();
    return { knock, idle, opened, closed }; });
  check('when no one talks, the corner says it is still listening, and shows a knock it heard', fx.knock === 'Heard: knocking' && /Listening for sounds|No one talking/.test(fx.idle), JSON.stringify(fx));
  check('music for a few seconds opens Feel the music, and it closes when the music stops', fx.opened && fx.closed, JSON.stringify(fx));
  await page.evaluate(() => window.__echo.handleSpeechError('not-allowed'));
  check('mic-blocked error explains what to do', /microphone is blocked/.test(await text(page, '#noticeText')));
  await page.click('#noticeClose');

  check('no JavaScript errors (welcome + listening)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 1b. Privacy: a fresh visit keeps speech on the phone ----------
{
  phonePage.privateDefault = true;
  const page = await phonePage();
  phonePage.privateDefault = false;
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded' });
  const p = await page.evaluate(() => ({ engine: window.__echo.S.engine, picked: document.querySelector('[data-engine-pick="phone"]').getAttribute('aria-checked'), note: document.getElementById('engineNote').textContent }));
  check('privacy: a new visitor gets private captions (speech stays on the phone), not the online service', p.engine === 'phone', JSON.stringify(p));
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ engine: 'browser', onboarded: true })));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const old = await page.evaluate(() => window.__echo.S.engine);
  check('privacy: someone who had the old online default (never picked it) moves to private captions', old === 'phone', old);
  await page.ctx.close();
}

// ---------- 2. Demo ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.click('#demoFromWelcome');
  const t0 = Date.now();
  const until = async (ms) => { const w = t0 + ms - Date.now(); if (w > 0) await sleep(w); };
  await until(7600);
  check('demo shows captions without a microphone', (await page.$$('#lines .line')).length >= 2);
  check('demo doorbell alert shows', /door/i.test(await text(page, '#alertTitle')));
  check('demo banner says which part of the tour it is', /2 of 6/.test(await text(page, '#noticeText')), await text(page, '#noticeText'));
  await shot(page, '08-demo-doorbell');
  check('the demo shows a "Back to home" button', await visible(page, '#demoHome'));
  await page.click('#mainBtn');
  await page.click('#replyBtn');
  await sleep(200);
  const locked = await page.evaluate(() => ({ demo: window.__echo.state.demo, listening: window.__echo.state.listening, reply: document.querySelector('#reply').open }));
  check('during the demo, taps do nothing (watch only)', locked.demo && !locked.listening && !locked.reply, JSON.stringify(locked));
  await until(11400);
  check('demo name alert uses "Alex" when no name is set', /Alex/.test(await text(page, '#alertTitle')), await text(page, '#alertTitle'));
  await until(14600);
  check('demo marks the called-out line as "said loudly"', /said loudly/.test(await text(page, '#lines .line.loud')));
  check('demo marks the aside as "said quietly"', /said quietly/.test(await text(page, '#lines .line.quiet')));
  check('demo writes [laughter] into the captions',/\[laughter\]/.test(await text(page, '#lines')));
  check('demo labels the two voices', /Voice A/.test(await text(page, '#lines')) && /Voice B/.test(await text(page, '#lines')));
  const moods = await page.$$eval('#lines .mood-tag', els => els.map(e => e.textContent).join(' | '));
  check('demo shows how people sound: happy, joking and upset', /happy/.test(moods) && /joking/.test(moods) && /upset/.test(moods), moods);
  check('demo shows the talking-speed badge', await visible(page, '#pace'), await text(page, '#paceText'));
  await until(16600);
  const urg = await page.evaluate(() => { const a = document.querySelector('#alert'); return !a.hidden && a.classList.contains('urgent') && a.getBoundingClientRect().height >= innerHeight - 1; });
  check('demo shows a full-screen urgent alert', urg);
  await shot(page, '08b-demo-alarm');
  await until(19400);
  check('demo dismisses the alarm by itself', await page.$eval('#alert', a => a.hidden));
  await until(22200);
  check('demo shows an "I\'m Deaf" card', await page.$eval('#show', d => d.open) && /Deaf/.test(await text(page, '#showText')));
  await until(24400);
  check('demo shows a quick reply in big letters', (await text(page, '#showText')) === 'Could you say that again?');
  await until(27600);
  check('demo opens Catch me up', await page.$eval('#recapDlg', d => d.open) && !(await page.$eval('#show', d => d.open)));
  await until(31600);
  const dm = await page.evaluate(() => ({ open: document.querySelector('#homeMap').open, door: document.querySelector('#hmPlan [data-room="Front door"]').className, hall: document.querySelector('#hmPlan [data-room="Hallway"]').className }));
  check('demo opens the home map with the door and the alarm lit up', dm.open && /hot/.test(dm.door) && /hot/.test(dm.hall), JSON.stringify(dm));
  await shot(page, '08c-demo-map');
  await until(37600);
  const dmu = await page.evaluate(() => ({ open: document.querySelector('#music').open, bpm: document.querySelector('#musicBpm').textContent, words: document.querySelectorAll('#musicLyrics span').length }));
  check('demo shows Feel the music with the beat and flowing words', dmu.open && /beats a minute/.test(dmu.bpm) && dmu.words >= 5, JSON.stringify(dmu));
  check('the Stop button stays on screen under the lyrics', await page.$eval('#musicStop', b => b.getBoundingClientRect().bottom <= innerHeight));
  await sleep(1200);
  await shot(page, '08d-demo-music');
  const dmg = await page.evaluate(() => {
    const c = document.querySelector('#musicGraph'), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
    let lit = 0, warm = 0, cool = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 40) { lit++; if (d[i] > d[i + 2] + 40) warm++; if (d[i + 2] > d[i] + 40) cool++; }
    return { lit, warm, cool, beats: window.__echo.mg.pts.filter(p => p.beat).length };
  });
  check('demo music shows the song in colors: low notes red, high notes blue, a line for each beat', dmg.lit > 300 && dmg.warm > 20 && dmg.cool > 20 && dmg.beats >= 3, JSON.stringify(dmg));
  check('the music picture and its key fit on the phone screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await until(42600);
  check('demo closes the music screen and says what else is in Settings', !(await page.$eval('#music', d => d.open)) && /Also in Settings/.test(await text(page, '#noticeText')), await text(page, '#noticeText'));
  check('there is no Voice view any more: the colored picture is only for music', !(await page.$('#voiceViewBtn')) && !(await page.$('#voiceView')));
  await until(45600);
  check('demo ends with an invitation to start', /demo/.test(await text(page, '#noticeText')) && await visible(page, '#noticeAction'));
  check('demo did not save "Alex" as your name', (await page.evaluate(() => JSON.stringify(window.__echo.S.names))) === '[]');
  check('demo never turned on the microphone', await page.evaluate(() => window.__echo.state.audio === null && !window.__echo.state.listening));
  await shot(page, '09-demo-end');
  check('after the demo, "Back to home" goes away and taps work again', !(await visible(page, '#demoHome')));
  await page.evaluate(() => window.__echo.startDemo());
  await sleep(1500);
  await page.click('#demoHome');
  await sleep(400);
  const home = await page.evaluate(() => ({ demo: window.__echo.state.demo, welcome: document.querySelector('#welcome').open, atHome: document.querySelector('#welcome').classList.contains('at-home') }));
  check('"Back to home" stops the demo and opens the home page', !home.demo && home.welcome && home.atHome, JSON.stringify(home));
  check('no JavaScript errors (demo)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 2b. Who is talking, while you were away, urgent alerts that wait for you ----------
{
  const page = await phonePage();
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const d = document.getElementById('welcome'); if (d.open) d.close(); });

  // who is talking: lines get voice labels once two voices are heard
  await page.evaluate(() => {
    const E = window.__echo;
    E.onFinal('Hi, thanks for coming in.', 0.9, '', 'A');
    E.onFinal('Can I get you a drink?', 0.9, '', 'A');
  });
  check('one voice: no labels yet', (await page.$$('#lines .voice-chip')).length === 0);
  await page.evaluate(() => window.__echo.onFinal('Yes please, some water.', 0.9, '', 'B'));
  const chips = await page.$$eval('#lines .voice-chip', bs => bs.map(b => b.textContent));
  check('two voices: every line says whose voice it was', chips.join(',') === 'Voice A,Voice A,Voice B', chips.join(','));
  check('a new voice starts a new block', await page.$eval('#lines .line:last-child', p => p.classList.contains('turn')));
  await page.click('#lines .line:first-child .voice-chip');
  await sleep(150);
  check('tapping a label asks who it is', await page.$eval('#voiceDlg', d => d.open) && /Voice A/.test(await text(page, '#voiceNameTitle')));
  await page.type('#voiceNameIn', 'Nurse');
  await page.click('#voiceNameForm button[type="submit"]');
  await sleep(150);
  const named = await page.$$eval('#lines .voice-chip', bs => bs.map(b => b.textContent));
  check('naming a voice relabels all its lines', named.join(',') === 'Nurse,Nurse,Voice B', named.join(','));
  await shot(page, '10-voices');

  // urgent alert: keeps going until "I've seen it", with a text to the help contact
  await page.evaluate(() => { const E = window.__echo; E.S.helpName = 'Mom'; E.S.helpNumber = '+1 555 123 4567'; });
  const urgent = await page.evaluate(async () => {
    const got = [];
    navigator.vibrate = p => { got.push(p); return true; };
    window.__echo.raiseAlert('alarm');
    const first = got.length;
    await new Promise(r => setTimeout(r, 8400));
    return { first, later: got.length, ok: document.getElementById('alertClose').textContent, help: document.getElementById('alertHelp').getAttribute('href'),
      helpText: document.getElementById('alertHelp').textContent, helpShown: !document.getElementById('alertHelp').hidden };
  });
  check('urgent alert keeps buzzing until you say you saw it', urgent.later > urgent.first && urgent.ok === 'I\'ve seen it', JSON.stringify(urgent));
  check('urgent alert offers to text your help contact', urgent.helpShown && urgent.helpText === 'Text Mom' && /^sms:\+15551234567\?&body=.*alarm/i.test(urgent.help), urgent.help);
  await shot(page, '11-urgent-help');
  const full = await page.$eval('#alert', a => { const r = a.getBoundingClientRect(); return { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, up: getComputedStyle(a.querySelector('.alert-title')).textTransform }; });
  check('urgent alerts fill the screen with a huge icon and big words', full.w >= full.vw - 1 && full.h >= full.vh - 1 && full.up === 'uppercase', JSON.stringify(full));
  await page.click('#alertClose');
  const after = await page.evaluate(async () => {
    const got = [];
    navigator.vibrate = p => { got.push(p); return true; };
    await new Promise(r => setTimeout(r, 8400));
    return got.filter(p => Array.isArray(p)).length;
  });
  check('"I\'ve seen it" stops it', after === 0 && !(await visible(page, '#alert')), String(after));
  const doorHelp = await page.evaluate(() => { window.__echo.raiseAlert('doorbell'); return !document.getElementById('alertHelp').hidden; });
  check('non-urgent alerts don\'t offer the help text', doorHelp === false);
  await page.click('#alertClose');

  // loud alarm for partial hearing: off by default; when on, urgent alerts beep loudly until "I've seen it"
  const loud = await page.evaluate(async () => {
    const E = window.__echo;
    const off = (E.raiseAlert('alarm'), !!E.state.loud);
    document.getElementById('alertClose').click();
    E.S.loudAlarm = true;
    E.raiseAlert('doorbell');
    const door = !!E.state.loud;
    document.getElementById('alertClose').click();
    E.raiseAlert('siren');
    await new Promise(r => setTimeout(r, 300));
    const on = !!E.state.loud, ctx = E.state.loudCtx ? E.state.loudCtx.state : 'none', guard = E.state.selfSoundUntil > Date.now() + 60000;
    return { off, door, on, ctx, guard, setting: !!document.getElementById('optLoudAlarm') };
  });
  check('loud alarm (for partial hearing) is off by default and only for urgent alerts', loud.setting && !loud.off && !loud.door, JSON.stringify(loud));
  check('with it on, a siren plays a loud alarm and the phone ignores its own sound', loud.on && loud.ctx === 'running' && loud.guard, JSON.stringify(loud));
  await page.click('#alertClose');
  const loudStop = await page.evaluate(() => { const E = window.__echo; const r = { playing: !!E.state.loud, quietSoon: E.state.selfSoundUntil < Date.now() + 2000 }; E.S.loudAlarm = false; return r; });
  check('"I\'ve seen it" stops the loud alarm', !loudStop.playing && loudStop.quietSoon, JSON.stringify(loudStop));
  const chime = await page.evaluate(() => {
    const E = window.__echo; E.S.alertChime = true; E.state.chimeAt = 0;
    E.raiseAlert('doorbell'); const door = E.state.chimeAt > 0; document.getElementById('alertClose').click();
    E.S.alertChime = false; E.state.chimeAt = 0; E.raiseAlert('doorbell'); const off = E.state.chimeAt > 0; document.getElementById('alertClose').click();
    return { door, off };
  });
  check('the soft chime plays for the doorbell only when it is on', chime.door && !chime.off, JSON.stringify(chime));

  // while you were away
  const awayShown = await page.evaluate(() => {
    const E = window.__echo, t0 = Date.now() - 6 * 60000;
    E.away.leave(t0);
    E.raiseAlert('doorbell');
    E.onFinal('Sam, your taxi is here.', 0.9, '', 'B');
    E.cameBack(Date.now());
    return { shown: !document.getElementById('away').hidden, text: document.getElementById('away').textContent };
  });
  check('coming back shows what happened while you were away', awayShown.shown && /While you were away \(6 min\)/.test(awayShown.text) && /Someone at the door at/.test(awayShown.text) && /1 line of talking/.test(awayShown.text),
    awayShown.text);
  await shot(page, '12-away');
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => `${x.id}: ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems with voices, help and away cards', ax.length === 0, ax.join(' | '));
  await page.click('#awayOk');
  check('OK closes the away card', !(await visible(page, '#away')));

  // settings
  await page.click('#settingsBtn');
  await sleep(200);
  check('settings has "Tell voices apart" (on) and the help contact', await page.$eval('#optVoices', c => c.checked) && (await page.$eval('#helpName', i => i.value)) === 'Mom');
  check('no JavaScript errors (voices, away, urgent)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 2c. Where sounds come from, night guard, alerts on the watch ----------
{
  const page = await phonePage();
  await page.ctx.overridePermissions(BASE, ['microphone', 'notifications']);
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const d = document.getElementById('welcome'); if (d.open) d.close(); });

  // direction: feed the app sound from two microphones, as the glasses would
  const dir = await page.evaluate(() => {
    const E = window.__echo;
    const block = (delayR, seed) => {
      let s = seed; const noise = [];
      for (let i = 0; i < 2100; i++) { s = (s * 16807) % 2147483647; noise.push((s / 2147483647 - 0.5) * 0.6); }
      let h = seed + 99;
      const L = Float32Array.from({ length: 2048 }, (_, i) => { h = (h * 16807) % 2147483647; return noise[i + 30] + 0.01 * (h / 2147483647 - 0.5); });
      const R = Float32Array.from({ length: 2048 }, (_, i) => { h = (h * 16807) % 2147483647; return noise[i + 30 - delayR] + 0.01 * (h / 2147483647 - 0.5); });
      return [L, R];
    };
    for (let k = 0; k < 8; k++) E.audioBlock(block(16, 11 + k), 48000);      // right hears it later: from the left
    E.raiseAlert('doorbell');
    const alert = { arrow: document.getElementById('alertDir').textContent, shown: !document.getElementById('alertDir').hidden, detail: document.getElementById('alertDetail').textContent };
    document.getElementById('alert').hidden = true;
    for (let k = 0; k < 8; k++) E.audioBlock(block(-16, 41 + k), 48000);     // from the right
    E.onFinal('Over here, on this side.', 0.9);
    const line = document.querySelector('#lines .line:last-child .dir-arrow');
    return { alert, lineArrow: line && line.textContent, lineLabel: line && line.getAttribute('aria-label') };
  });
  check('glasses microphones: an alert shows which side it came from', dir.alert.shown && dir.alert.arrow === '←' && /on your left/.test(dir.alert.detail), JSON.stringify(dir.alert));
  check('glasses microphones: a caption line shows where the voice came from', dir.lineArrow === '→' && /on your right/.test(dir.lineLabel), JSON.stringify(dir));
  await shot(page, '13-direction');

  // settings explain direction honestly on a one-microphone phone
  await page.click('#settingsBtn');
  await sleep(200);
  check('settings say a phone with one microphone gives no direction yet', /one microphone/.test(await text(page, '#directionNote')), await text(page, '#directionNote'));

  // alerts on the watch: turning it on asks for notifications and sends a sample
  await page.click('#optNotify');
  await sleep(500);
  check('"Alerts on my watch" turns on and sends a sample notification', (await page.$eval('#optNotify', c => c.checked)) && (await page.evaluate(() => window.__echo.notified)) >= 1,
    String(await page.evaluate(() => window.__echo.notified)));

  // night guard: a fake battery that isn't charging
  await page.evaluate(() => { window.__fakeBat = { charging: false, level: 0.15, onchargingchange: null, onlevelchange: null }; navigator.getBattery = async () => window.__fakeBat; });
  await page.click('#nightFromSettings');
  for (let i = 0; i < 30 && !(await page.evaluate(() => window.__echo.state.listening)); i++) await sleep(200);
  check('night guard opens full screen and listens with captions off', await page.$eval('#night', d => d.open) && await page.evaluate(() => window.__echo.state.listening && !window.__echo.state.recogWanted && window.__echo.state.night));
  await shot(page, '14-night');
  check('night guard reminds you to get a strobe smoke alarm if you have none', await visible(page, '#nightStrobe'));
  const pw = await page.evaluate(async () => {
    const p = document.querySelector('#nightPower'); const low = !p.hidden && /15%/.test(p.textContent);
    window.__fakeBat.charging = true; window.__fakeBat.onchargingchange();
    const plugged = p.hidden;
    window.__fakeBat.charging = false; window.__fakeBat.onchargingchange();
    return { low, plugged, back: !p.hidden };
  });
  check('night guard warns when the phone is not charging or low, and clears when plugged in', pw.low && pw.plugged && pw.back, JSON.stringify(pw));
  // wake-up alarm: set a time, then pretend it's past it
  await page.evaluate(() => { const i = document.querySelector('#nightWake'); i.value = '06:30'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  const wake = await page.evaluate(() => {
    const note = document.querySelector('#nightWakeNote').textContent;
    const early = window.__echo.checkWake(Date.now() + 1000);
    const fired = window.__echo.checkWake(Date.now() + 25 * 3600 * 1000);
    return { saved: window.__echo.S.wakeAt, note: /Alarm set for/.test(note), early, fired, title: document.querySelector('#nightAlarmTitle').textContent, shown: !document.querySelector('#nightAlarm').hidden, no911: document.querySelector('#night911').hidden };
  });
  check('wake-up alarm: set a time, and at that time night guard\'s alarm goes off', wake.saved === '06:30' && wake.note && !wake.early && wake.fired && wake.title === 'Time to wake up' && wake.shown && wake.no911, JSON.stringify(wake));
  await page.click('#nightAwake');
  await page.evaluate(() => { const i = document.querySelector('#nightWake'); i.value = ''; i.dispatchEvent(new Event('change', { bubbles: true })); });
  const ignored = await page.evaluate(() => { window.__echo.raiseAlert('dog'); return document.getElementById('nightAlarm').hidden; });
  check('night guard ignores sounds not worth waking for (a dog)', ignored);
  const before = await page.evaluate(() => window.__echo.notified);
  const alarm = await page.evaluate(() => {
    window.__got = [];
    navigator.vibrate = p => { window.__got.push(p); return true; };
    window.__echo.S.helpName = 'Mom'; window.__echo.S.helpNumber = '5551234567';
    window.__echo.raiseAlert('alarm');
    return { shown: !document.getElementById('nightAlarm').hidden, title: document.getElementById('nightAlarmTitle').textContent };
  });
  check('a smoke alarm at night fills the screen with "I\'m awake"', alarm.shown && /Alarm/i.test(alarm.title) && await visible(page, '#nightAwake'), JSON.stringify(alarm));
  check('the alarm also goes to the watch', (await page.evaluate(() => window.__echo.notified)) > before);
  const again = await page.evaluate(async () => { const t0 = window.__echo.nightNow.t0; await new Promise(r => setTimeout(r, 50)); window.__echo.raiseAlert('alarm'); return { same: window.__echo.nightNow.t0 === t0, stage: document.getElementById('night').dataset.stage }; });
  check('hearing the same alarm again does not restart the steps (it still gets stronger at 30 s)', again.same, JSON.stringify(again));
  await shot(page, '15-night-alarm');
  await sleep(31500);
  const st2 = await page.evaluate(() => ({ stage: document.getElementById('night').dataset.stage, note: document.getElementById('nightStage').textContent, buzzes: window.__got.length }));
  check('after 30 seconds unanswered it strobes and buzzes nonstop', st2.stage === '2' && st2.buzzes >= 7, JSON.stringify(st2));
  await sleep(30000);
  const st3 = await page.evaluate(() => ({ stage: document.getElementById('night').dataset.stage, help: !document.getElementById('nightHelp').hidden, href: document.getElementById('nightHelp').getAttribute('href') }));
  check('after a minute it offers to text your help contact', st3.stage === '3' && st3.help && /^sms:5551234567/.test(st3.href), JSON.stringify(st3));
  await shot(page, '16-night-help');
  await page.click('#nightAwake');
  check('"I\'m awake" ends the alarm and night guard keeps watching', await visible(page, '#nightIdle') && !(await visible(page, '#nightAlarm')));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => `${x.id}: ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in night guard', ax.length === 0, ax.join(' | '));
  // the fake test microphone beeps; if night guard heard it as an alarm meanwhile, answer it first
  if (await visible(page, '#nightAlarm')) await page.click('#nightAwake');
  await page.click('#nightStop');
  await sleep(300);
  check('stopping night guard turns the microphone it started back off', !(await page.$eval('#night', d => d.open)) && !(await page.evaluate(() => window.__echo.state.listening)));
  check('no JavaScript errors (direction, night, watch)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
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
  await page.$eval('#feedbackBtn', b => b.click());
  await sleep(200);
  await page.click('[data-fb-kind="Idea"]');
  await page.type('#feedbackText', 'Add a bigger font');
  const fb = await page.evaluate(() => ({ open: document.querySelector('#feedbackDlg').open, href: document.querySelector('#feedbackPost').href }));
  check('feedback writes a GitHub issue link with the note in it', fb.open && fb.href.startsWith('https://github.com/rubberly/echolens/issues/new?title=Idea') && fb.href.includes(encodeURIComponent('Add a bigger font')), fb.href.slice(0, 120));
  await page.click('#feedbackDlg [data-close]');
  await page.click('#settingsBtn');
  await sleep(300);
  await page.$eval('#musicFromSettings', b => b.click());
  await sleep(400);
  const mus = await page.evaluate(async () => {
    const e = window.__echo, RATE = 44100, BLOCK = 2048; let beats0 = 0;
    if (e.state.audio && e.state.audio.proc) e.state.audio.proc.onaudioprocess = null; // only our made-up beat, not the fake microphone
    const p = document.querySelector('#musicPulse');
    for (let b = 0; b < 90; b++) {
      const blk = new Float32Array(BLOCK);
      for (let i = 0; i < BLOCK; i++) { const t = (b * BLOCK + i) / RATE, k = t % 0.5; blk[i] = 0.6 * Math.exp(-k / 0.06) * Math.sin(2 * Math.PI * 60 * k); }
      e.musicBlock(blk, RATE);
      await new Promise(r => setTimeout(r, 46));
    }
    // the picture: a low hum, then a high whistle, sits low and red, then high and blue
    const tone = (hz, n) => { for (let b = 0; b < n; b++) { const blk = new Float32Array(BLOCK); for (let i = 0; i < BLOCK; i++) blk[i] = 0.3 * Math.sin(2 * Math.PI * hz * (b * BLOCK + i) / RATE); e.musicBlock(blk, RATE); } return e.mg.pts[e.mg.pts.length - 1]; };
    const low = tone(150, 4), high = tone(2500, 4);
    return { open: document.querySelector('#music').open, on: e.state.music, bpm: document.querySelector('#musicBpm').textContent, low: e.mgPos(low.hz), high: e.mgPos(high.hz) };
  });
  check('the music picture puts a low hum low and a high whistle high', mus.low < 0.25 && mus.high > 0.75, JSON.stringify(mus));
  check('feel the music: taps with the beat and shows the tempo', mus.open && mus.on && /^1(1\d|2[0-6]) /.test(mus.bpm) && /beats a minute/.test(mus.bpm), JSON.stringify(mus));
  await page.click('#musicStop');
  await sleep(200);
  check('stopping the music screen turns it off', !(await page.evaluate(() => window.__echo.state.music)));
  // background noise: notes for music, speech bubbles for other voices, bigger when louder, a warning while someone talks
  const ambs = await page.evaluate(async () => {
    const e = window.__echo, box = document.querySelector('#ambient'), cat = (n, s) => [{ categoryName: n, score: s }];
    const wasOn = e.state.listening; e.state.listening = true; e.ambient.reset();
    for (let i = 0; i < 6; i++) e.ambientUpdate(cat('Music', 0.2));
    const quiet = { shown: !box.hidden, label: document.querySelector('#ambLabel').textContent, notes: box.querySelectorAll('.amb-note').length, level: +box.style.getPropertyValue('--amb'), warn: !document.querySelector('#ambWarn').hidden };
    for (let i = 0; i < 8; i++) { e.state.voiceAt = Date.now(); e.ambientUpdate([{ categoryName: 'Music', score: 0.75 }, { categoryName: 'Speech', score: 0.6 }]); }
    const loud = { level: +box.style.getPropertyValue('--amb'), warn: document.querySelector('#ambWarn').textContent, big: box.querySelector('.amb-i').getBoundingClientRect().width };
    const capTop = document.querySelector('#captions').getBoundingClientRect().top, boxBottom = box.getBoundingClientRect().bottom;
    for (let i = 0; i < 30; i++) e.ambientUpdate([]);
    for (let i = 0; i < 10; i++) e.ambientUpdate(cat('Hubbub, speech noise, speech babble', 0.55));
    const chat = { label: document.querySelector('#ambLabel').textContent, bubbles: box.querySelectorAll('.amb-bubble').length };
    for (let i = 0; i < 6; i++) e.ambientUpdate([{ categoryName: 'Siren', score: 0.8 }, { categoryName: 'Crowd', score: 0.6 }]);
    for (let i = 0; i < 30; i++) e.ambientUpdate([]);
    const sirenHidden = box.hidden;
    e.ambient.reset(); e.showAmbient(null, 0); e.state.listening = wasOn;
    return { quiet, loud, chat, sirenHidden, above: boxBottom <= capTop + 1 };
  });
  check('background music shows small see-through notes with a label, no warning when quiet', ambs.quiet.shown && ambs.quiet.label === 'Music' && ambs.quiet.notes >= 5 && ambs.quiet.level < 0.5 && !ambs.quiet.warn, JSON.stringify(ambs.quiet));
  check('louder music grows the notes and warns it may affect the captions, above the captions not over them', ambs.loud.level > ambs.quiet.level + 0.3 && /Music may be affecting captions/.test(ambs.loud.warn) && ambs.above, JSON.stringify(ambs.loud) + ' above:' + ambs.above);
  check('other people talking shows speech bubbles labeled "Other voices"', ambs.chat.label === 'Other voices' && ambs.chat.bubbles >= 5, JSON.stringify(ambs.chat));
  check('a siren is never shown as background noise', ambs.sirenHidden);
  // home map: a doorbell a minute ago lights up the front door
  await page.evaluate(() => { localStorage.setItem('echolens.soundLog', JSON.stringify([{ type: 'doorbell', at: Date.now() - 60000 }, { type: 'water', at: Date.now() - 5 * 3600e3 }])); window.__echo.renderHomeMap(); });
  const map = await page.evaluate(() => { const r = n => document.querySelector(`#hmPlan [data-room="${n}"]`); return { door: r('Front door').className, doorText: r('Front door').textContent, kitchen: r('Kitchen').className, bath: r('Bathroom').className }; });
  check('home map lights up the room each sound comes from', /hot/.test(map.door) && /Someone at the door/.test(map.doorText) && /had/.test(map.kitchen) && !/hot|had/.test(map.bath), JSON.stringify(map));
  await page.evaluate(() => { const s = document.querySelector('#hmRooms select[data-type="water"]'); s.value = 'Bathroom'; s.dispatchEvent(new Event('change')); });
  check('you can move a sound to another room', await page.evaluate(() => window.__echo.S.rooms.water === 'Bathroom' && /had/.test(document.querySelector('#hmPlan [data-room="Bathroom"]').className)));
  // flowing lyrics: sung words show on the music screen, sized by loudness
  await page.$eval('#musicFromSettings', b => b.click());
  await sleep(300);
  const lyr = await page.evaluate(() => { window.__echo.onFinal('shine on through the night', 0.9); return [...document.querySelectorAll('#musicLyrics span')].map(s => [s.textContent, parseInt(s.style.fontSize)]); });
  check('flowing lyrics: sung words appear on the music screen, sized by loudness', lyr.length === 5 && lyr[0][0] === 'shine' && lyr.every(([, px]) => px >= 20 && px <= 52), JSON.stringify(lyr));
  await page.click('#musicStop');
  await sleep(200);
  await page.click('#settingsBtn');
  await sleep(300);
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
  await shot(page, '13-reply');
  await page.click('#phrases button:nth-child(1)');
  await sleep(300);
  check('a quick reply shows big in one tap', await page.$eval('#show', d => d.open) && (await text(page, '#showText')) === 'Could you say that again?');
  await page.click('#showQuick button:nth-child(2)');
  check('quick replies on the big screen swap the text', (await text(page, '#showText')) === 'A bit slower, please.');
  await page.click('#show [data-close]');
  await page.click('#replyBtn');
  await sleep(200);
  await page.type('#replyText', 'Could you say that again?');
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

// ---------- 3b. Training lab: machine learning on the AI sound model's scores ----------
// Made-up sound-model output per type (as YAMNet lights up its own scores for each), run inside the page.
function genFrames(type, count, s) {
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const P = {
    Talking: { 0: 0.75, 1: 0.35, 2: 0.2 },
    'TV or music': { 132: 0.6, 0: 0.3, 137: 0.25 },
    'Kitchen and dishes': { 433: 0.4, 435: 0.35, 441: 0.2 },
    'Fan or air conditioning': { 341: 0.45, 506: 0.3 },
    'Doorbell or knock': { 349: 0.6, 350: 0.3, 353: 0.2 },
    Laughter: { 13: 0.6, 14: 0.3, 16: 0.2 },
  }[type];
  const out = [];
  for (let f = 0; f < count; f++) {
    const m = new Map();
    for (const [i, v] of Object.entries(P)) m.set(Number(i), Math.max(0, Math.min(1, v + (R() - 0.5) * 0.4)));
    for (let k = 0; k < 6; k++) { const i = Math.floor(R() * 521); m.set(i, Math.max(m.get(i) || 0, R() * 0.15)); }
    out.push([...m].filter(([, v]) => v >= 0.005).map(([i, v]) => [i, Math.round(v * 1000) / 1000]).sort((a, b) => a[0] - b[0]));
  }
  return out;
}
// a voiced block (like a vowel, or a fan's motor hum): the old rule buzzes for both
function voicedBlock() {
  const a = new Float32Array(2048);
  for (let i = 0; i < a.length; i++) { const t = i / 48000; a[i] = 0.2 * Math.sin(2 * Math.PI * 140 * t) + 0.1 * Math.sin(2 * Math.PI * 280 * t); }
  return a;
}
{
  const page = await labPage();
  await openLab(page);
  check('training lab page opens', await page.evaluate(() => !!window.__lab && document.title.includes('training')));
  check('Train is off until there are recordings', await page.$eval('#trainBtn', b => b.disabled));
  await shot(page, '20-lab-empty');

  // a real 8-second recording through the (fake) microphone and the real AI sound model
  await page.click('#recTalk');
  let note = '';
  for (let i = 0; i < 120 && !/Saved|can't|isn't/.test(note); i++) { await sleep(1000); note = await text(page, '#recNote'); }
  check('recording runs through the AI sound model and is saved', /Saved: Talking/.test(note), note);
  const saved = await page.evaluate(() => window.__lab.recs[0] && window.__lab.recs[0].frames);
  check('a recording keeps the sound model\'s scores, not the sound', Array.isArray(saved) && saved.length >= 6 && Array.isArray(saved[0][0]) /* 6+: a busy test machine's fake microphone can run at half speed */, saved ? saved.length + ' half-seconds' : 'none');
  check('the lab shows what the AI sound model hears', (await text(page, '#yamTop')) !== '—', await text(page, '#yamTop'));
  await page.click('#micBtn'); // microphone off, so live sound doesn't mix into the checks below

  // plenty of made-up examples of four types
  await page.evaluate(`window.genFrames = ${genFrames.toString()}; window.voicedBlock = ${voicedBlock.toString()}`);
  await page.evaluate(() => {
    const recs = [];
    let seed = 101;
    for (const type of ['Talking', 'TV or music', 'Kitchen and dishes', 'Fan or air conditioning']) {
      for (let k = 0; k < 8; k++) {
        recs.push({ id: seed, talk: type === 'Talking', kind: type === 'Talking' ? 'One person, close' : type, at: Date.now(), frames: window.genFrames(type, 15, seed++) });
      }
    }
    localStorage.setItem('echolens.lab.recs', JSON.stringify(recs));
  });
  await page.reload({ waitUntil: 'networkidle0' }); for (let i = 0; i < 40 && !(await visible(page, '#labContent')); i++) await sleep(150);
  check('lab counts recordings per type', /Talking: 8/.test(await text(page, '#typeCounts')) && /TV or music: 8/.test(await text(page, '#typeCounts')), await text(page, '#typeCounts'));
  await page.click('#trainBtn');
  for (let i = 0; i < 30 && !(await visible(page, '#results')); i++) await sleep(500);
  const acc = parseInt(await text(page, '#rAcc'), 10), fb = parseInt(await text(page, '#rFalse'), 10);
  check('training scores itself on recordings it did not learn from', /didn't learn from/.test(await text(page, '#testedOn')), await text(page, '#testedOn'));
  check('trained model sorts the four types (90%+ right)', acc >= 90, `${acc}% right; ${await text(page, '#trainNote')}`);
  check('trained model rarely buzzes for TV, dishes or fan (10% or less)', fb <= 10, `${fb}%`);
  check('results show each type and what it mixes up', (await page.$$('#perType li')).length === 4 && (await text(page, '#mixups')).length > 5);
  await shot(page, '21-lab-trained');
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const labAxe = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }))
    .violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in the training lab', labAxe.length === 0, labAxe.join(' | '));

  // live: a voiced hum buzzes only when the model says the type is Talking
  await page.evaluate(`window.genFrames = ${genFrames.toString()}; window.voicedBlock = ${voicedBlock.toString()}`);
  const live = await page.evaluate(async () => {
    const { denseScores } = await import('./core.js');
    const lab = window.__lab, ring = document.getElementById('ring');
    const hear = (type, seed) => { for (const f of window.genFrames(type, 4, seed)) lab.onFrame(denseScores(f), f.map(([index, score]) => ({ index, score }))); };
    const buzzOn = () => { let on = 0; for (let i = 0; i < 10; i++) { lab.onBlock(window.voicedBlock(), 48000); if (ring.className) on++; } return on; };
    hear('Talking', 5001);
    const talk = { gate: lab.talkOn, buzz: buzzOn(), top: document.querySelector('#liveTypes li').textContent };
    hear('Fan or air conditioning', 5002);
    const fan = { gate: lab.talkOn, buzz: buzzOn(), top: document.querySelector('#liveTypes li').textContent };
    hear('TV or music', 5003);
    const tv = { gate: lab.talkOn, buzz: buzzOn(), top: document.querySelector('#liveTypes li').textContent };
    return { talk, fan, tv };
  });
  check('live: talking is recognized and buzzes', live.talk.gate && live.talk.buzz >= 8 && /^Talking/.test(live.talk.top), JSON.stringify(live.talk));
  check('live: a fan hum is recognized as a fan and does not buzz', !live.fan.gate && live.fan.buzz === 0 && /^Fan/.test(live.fan.top), JSON.stringify(live.fan));
  check('live: TV (with speech in it) is recognized as TV and does not buzz', !live.tv.gate && live.tv.buzz === 0 && /^TV/.test(live.tv.top), JSON.stringify(live.tv));
  await shot(page, '22-lab-live');

  await page.click('#useIt');
  const used = await page.evaluate(() => JSON.parse(localStorage.getItem('echolens.voiceModel')));
  check('"Use this training" hands the model to the app', used && used.version === 3 && used.roles.Talking.role === 'talk' && used.classes.length === 4);

  // the app's lip-reading mode now uses it
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const d = document.getElementById('welcome'); if (d.open) d.close(); });
  await page.evaluate(() => window.__echo.openLip());
  await sleep(600);
  await page.click('#mainBtn'); // stop the microphone so only our made-up sound reaches it
  await page.evaluate(() => { window.__echo.state.lipMode = true; });
  check('lip-reading mode says it uses your training', /4 types/.test(await text(page, '#lipModelNote')), await text(page, '#lipModelNote'));
  await page.evaluate(`window.genFrames = ${genFrames.toString()}; window.voicedBlock = ${voicedBlock.toString()}`);
  const appFeel = await page.evaluate(async () => {
    const { denseScores } = await import('./core.js');
    const E = window.__echo;
    const run = (type, seed) => {
      for (const f of window.genFrames(type, 4, seed)) E.handleCategories([], denseScores(f));
      const got = [];
      navigator.vibrate = p => { if (Array.isArray(p)) got.push(p); return true; };
      E.state.alertBuzzUntil = 0;
      for (let i = 0; i < 10; i++) { const b = window.voicedBlock(); let s = 0; for (const x of b) s += x * x; E.feelVoice(Math.sqrt(s / b.length), b, 48000); }
      return { buzzes: got.length, state: document.getElementById('lipState').textContent };
    };
    return { talk: run('Talking', 6001), fan: run('Fan or air conditioning', 6002), dishes: run('Kitchen and dishes', 6003) };
  });
  check('trained lip-reading buzzes for talking', appFeel.talk.buzzes >= 8, JSON.stringify(appFeel.talk));
  check('trained lip-reading stays still for a fan and dishes, and says what it hears',
    appFeel.fan.buzzes === 0 && appFeel.dishes.buzzes === 0 && /Hearing: Fan/.test(appFeel.fan.state), JSON.stringify(appFeel));
  await shot(page, '23-lip-trained');
  check('no JavaScript errors (lab)', page.errors.filter(e => !noise(e) && !/status of 404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

async function waitFor(page, fn, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await page.evaluate(fn).catch(() => false)) return true; await sleep(250); }
  return false;
}
// ---------- 3b2. The lab trains every part: alerts, caption tags, everyday noise, your name ----------
{
  const page = await labPage();
  await openLab(page);
  const groups = await page.$$eval('#otherKind optgroup', gs => gs.map(g => g.label + ':' + g.children.length));
  check('lab offers alerts, caption tags and everyday noise to record', groups.length === 3 && groups.some(g => /^Alerts:8/.test(g)) && groups.some(g => /^Caption tags:6/.test(g)), groups.join(' | '));
  await page.select('#otherKind', 'Doorbell or knock');
  check('lab says what a type will do', /door alert/.test(await text(page, '#otherRole')), await text(page, '#otherRole'));

  await page.evaluate(`window.genFrames = ${genFrames.toString()}`);
  await page.evaluate(() => {
    const recs = [];
    let seed = 701;
    for (const type of ['Talking', 'Doorbell or knock', 'Laughter', 'Fan or air conditioning']) {
      for (let k = 0; k < 6; k++) recs.push({ id: seed, talk: type === 'Talking', kind: type === 'Talking' ? 'Across a table' : type, cls: type, at: Date.now(), frames: window.genFrames(type, 10, seed++) });
    }
    localStorage.setItem('echolens.lab.recs', JSON.stringify(recs));
  });
  await page.reload({ waitUntil: 'networkidle0' }); for (let i = 0; i < 40 && !(await visible(page, '#labContent')); i++) await sleep(150);
  await page.click('#trainBtn');
  for (let i = 0; i < 30 && !(await visible(page, '#results')); i++) await sleep(300);
  check('results say what each type does', /Doorbell or knock → someone at the door alert/.test(await text(page, '#perType')) && /Laughter → \[laughter\] in captions/.test(await text(page, '#perType')),
    await text(page, '#perType'));

  await page.evaluate(`window.genFrames = ${genFrames.toString()}`);
  const live = await page.evaluate(async () => {
    const { denseScores } = await import('./core.js');
    const hear = (type, seed) => { for (const f of window.genFrames(type, 4, seed)) window.__lab.onFrame(denseScores(f), f.map(([index, score]) => ({ index, score }))); };
    hear('Doorbell or knock', 7101); hear('Laughter', 7102); hear('Fan or air conditioning', 7103);
    return document.getElementById('liveEvents').textContent;
  });
  check('live: the lab shows the doorbell alert, the laughter tag and the fan left alone',
    /Alert: Someone at the door/.test(live) && /Caption tag: \[laughter\]/.test(live) && /Left alone: Fan/.test(live), live);
  await shot(page, '25-lab-every-part');
  await page.click('#useIt');

  // your name: tap the words the captions used for it
  await page.$eval('#nameIn', el => { el.value = ''; });
  await page.type('#nameIn', 'Lucas');
  await page.evaluate(() => window.__lab.nameHeard('hey Lou cuss dinner is ready'));
  const chips = await page.$$('#nameHeard .name-row button');
  await chips[1].click(); await chips[2].click();
  await page.click('#nameSave');
  for (let i = 0; i < 20 && !/now match/.test(await text(page, '#nameNote')); i++) await sleep(100);
  const names = await page.evaluate(() => JSON.parse(localStorage.getItem('echolens.settings')).names);
  check('name step adds how captions spelled your name to name alerts', names.includes('Lucas') && names.includes('Lou cuss'), JSON.stringify(names));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const axeEvery = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => `${x.id}: ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in the lab (alerts, tags, name step)', axeEvery.length === 0, axeEvery.join(' | '));

  // the app: the trained doorbell raises its alert, laughter becomes a tag, the name spelling alerts
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const d = document.getElementById('welcome'); if (d.open) d.close(); });
  await page.evaluate(`window.genFrames = ${genFrames.toString()}`);
  const app = await page.evaluate(async () => {
    const { denseScores } = await import('./core.js');
    const E = window.__echo;
    E.S.soundAlerts = true; E.S.soundTags = true; E.S.alertTypes.water = true;
    const feed = (type, seed) => { for (const f of window.genFrames(type, 3, seed)) E.handleCategories([], denseScores(f)); };
    feed('Doorbell or knock', 7201);
    const alert = document.getElementById('alertTitle').textContent;
    document.getElementById('alert').hidden = true;
    feed('Laughter', 7202);
    const tags = document.getElementById('captions').textContent;
    // the training says "fan", but the built-in rules hear water running: since Dec 27 noise you taught it no longer hides other alerts
    document.getElementById('alertTitle').textContent = '';
    for (const f of window.genFrames('Fan or air conditioning', 4, 7203)) E.handleCategories([{ categoryName: 'Water tap, faucet', score: 0.9, index: 364 }], denseScores(f));
    const fanAlert = document.getElementById('alertTitle').textContent;
    E.onFinal('hey Lou cuss can you come here');
    return { alert, tags, fanAlert, nameAlert: document.getElementById('alertTitle').textContent };
  });
  check('app: your trained doorbell raises the door alert', /door/i.test(app.alert), app.alert);
  check('app: trained laughter goes into the captions', /laughter/.test(app.tags), app.tags.slice(-80));
  check('app: noise you taught it no longer hides other alerts (the built-in water alert still comes through)', /water/i.test(app.fanAlert), app.fanAlert);
  check('app: the name spelling from the lab raises the name alert', /Lou cuss/.test(app.nameAlert), app.nameAlert);
  check('no JavaScript errors (every part)', page.errors.filter(e => !noise(e) && !/status of 404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 3b2. Automatic training in the lab: it listens, the sound model labels, then it trains ----------
{
  const page = await labPage();
  await page.evaluateOnNewDocument(() => { window.__labAutoSeconds = 4; });
  await openLab(page);
  await page.click('#autoBtn');
  await waitFor(page, () => document.getElementById('autoBtn').textContent.includes('Stop'), 60000);
  check('lab: "Train it for me" starts only when pressed, and can be stopped', await page.$eval('#autoBtn', b => b.textContent.includes('Stop')));
  // what the AI sound model would say for talking and for a fan (alongside the fake microphone)
  await page.evaluate(async () => {
    const hear = (name, index) => window.__lab.onFrame(new Float32Array(521), [{ index, score: 0.85, name }, { index: index + 1, score: 0.3, name: 'x' }]);
    for (let i = 0; i < 12; i++) { hear('Speech', 0); hear('Mechanical fan', 300); await new Promise(r => setTimeout(r, 120)); }
  });
  await waitFor(page, () => !document.getElementById('autoBtn').textContent.includes('Stop'), 30000);
  await sleep(1500);
  const r = await page.evaluate(() => ({ note: document.getElementById('autoNote').textContent, auto: window.__lab.recs.filter(x => x.auto).map(x => x.cls), model: !!window.__lab.model && window.__lab.model.classes }));
  check('lab: it labels what it hears by itself (talking, fan)', r.auto.includes('Talking') && r.auto.includes('Fan or air conditioning'), JSON.stringify(r.auto));
  check('lab: …and trains when the time is up', Array.isArray(r.model) && r.model.includes('Talking') && r.model.includes('Fan or air conditioning') && /Learned/.test(r.note), r.note + ' ' + JSON.stringify(r.model));
  check('no JavaScript errors (automatic lab)', page.errors.filter(e => !noise(e) && !/status of 404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 3c. Password door, and training that goes to the product site by itself (GitHub is faked) ----------
{
  // first time: no key on the site yet, so the lab asks for a GitHub key and a new password
  let page = await labPage({ keyBox: null, unlocked: false });
  await openLab(page);
  check('the lab is closed until it has a password', !(await visible(page, '#labContent')) && await visible(page, '#gateSetup'));
  await shot(page, '24-lab-setup');
  await page.type('#setupToken', 'test-token');
  await page.type('#setupPass', 'short');
  await page.type('#setupPass2', 'short');
  await page.click('#gateSetup button[type="submit"]');
  await sleep(200);
  check('setup refuses a short password', /at least 8/.test(await text(page, '#gateNote')) && !(await visible(page, '#labContent')));
  for (const id of ['#setupPass', '#setupPass2']) { await page.$eval(id, el => { el.value = ''; }); await page.type(id, LAB_PASSWORD); }
  await page.click('#gateSetup button[type="submit"]');
  for (let i = 0; i < 40 && !(await visible(page, '#labContent')); i++) await sleep(200);
  const keyFile = page.gh.files['lab-key.json'];
  check('setup locks the key with the password and puts it on the site', await visible(page, '#labContent') && keyFile &&
    !keyFile.content.includes('test-token') && JSON.parse(keyFile.content).rounds === 600000, keyFile && keyFile.content.slice(0, 80));
  const box = keyFile.content;
  await page.ctx.close();

  // next visit: the password is asked for, and a wrong one keeps it closed
  page = await labPage({ keyBox: box, unlocked: false });
  await openLab(page);
  check('next time the lab asks for the password', await visible(page, '#gateOpen') && !(await visible(page, '#labContent')));
  await page.type('#gatePass', 'wrong-password');
  await page.click('#gateOpen button[type="submit"]');
  for (let i = 0; i < 30 && !/Wrong/.test(await text(page, '#gateNote')); i++) await sleep(200);
  check('a wrong password keeps it closed', /Wrong password/.test(await text(page, '#gateNote')) && !(await visible(page, '#labContent')));
  await page.$eval('#gatePass', el => { el.value = ''; });
  await page.type('#gatePass', LAB_PASSWORD);
  await page.click('#gateOpen button[type="submit"]');
  for (let i = 0; i < 40 && !(await visible(page, '#labContent')); i++) await sleep(200);
  check('the right password opens the lab', await visible(page, '#labContent'));
  check('lab says the product site has no training yet', /built-in rule/.test(await text(page, '#productNow')), await text(page, '#productNow'));

  // train: it goes to the product site by itself
  await page.evaluate(`window.genFrames = ${genFrames.toString()}`);
  await page.evaluate(() => {
    const recs = [];
    let seed = 301;
    for (const type of ['Talking', 'TV or music', 'Fan or air conditioning']) {
      for (let k = 0; k < 4; k++) recs.push({ id: seed, talk: type === 'Talking', kind: type === 'Talking' ? 'Across a table' : type, at: Date.now(), frames: window.genFrames(type, 12, seed++) });
    }
    localStorage.setItem('echolens.lab.recs', JSON.stringify(recs));
  });
  await page.reload({ waitUntil: 'networkidle0' });
  for (let i = 0; i < 40 && !(await visible(page, '#labContent')); i++) await sleep(150);
  check('the lab stays open in this tab after a reload', await visible(page, '#labContent'));
  await page.click('#trainBtn');
  for (let i = 0; i < 40 && !page.gh.files['voice-model.json']; i++) await sleep(200);
  const w1 = page.gh.writes.filter(w => w.file === 'voice-model.json');
  const first = JSON.parse((page.gh.files['voice-model.json'] || {}).content || '{}');
  check('training goes to the product site by itself', w1.length === 1 && w1[0].branch === 'pages' && first.version === 3 && first.classes.length === 3, JSON.stringify(page.gh.writes));
  for (let i = 0; i < 20 && !/^Sent/.test(await text(page, '#transferNote')); i++) await sleep(150);
  check('lab says it was sent', /^Sent/.test(await text(page, '#transferNote')) && /3 types/.test(await text(page, '#productNow')), await text(page, '#transferNote'));
  await shot(page, '25-lab-sent');

  // train again: it replaces the first
  await page.click('#trainBtn');
  for (let i = 0; i < 40 && page.gh.writes.filter(w => w.file === 'voice-model.json').length < 2; i++) await sleep(200);
  const w2 = page.gh.writes.filter(w => w.file === 'voice-model.json');
  const second = JSON.parse(page.gh.files['voice-model.json'].content);
  check('training again replaces the first', w2.length === 2 && w2[1].hadSha && second.transferredAt > first.transferredAt, JSON.stringify(w2));
  // a slider change is sent too (once, after you stop moving it)
  await page.$eval('#th', el => { for (const v of ['0.6', '0.7', '0.8']) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } });
  for (let i = 0; i < 50 && page.gh.writes.filter(w => w.file === 'voice-model.json').length < 3; i++) await sleep(200);
  await sleep(500);
  const w3 = page.gh.writes.filter(w => w.file === 'voice-model.json');
  check('moving a slider sends once, with the new setting', w3.length === 3 && JSON.parse(page.gh.files['voice-model.json'].content).threshold === 0.8, String(w3.length));

  // every phone: the app picks up the product site's training
  await page.goto(BASE + '?nosw=1', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.removeItem('echolens.voiceModel'); const d = document.getElementById('welcome'); if (d.open) d.close(); });
  await page.evaluate(() => window.__echo.loadProductModel());
  await sleep(200);
  await page.evaluate(() => window.__echo.openLip());
  await sleep(300);
  check('the app uses the newest training from the product site', (await page.evaluate(() => window.__echo.voiceModelSource)) === 'product' && /Sightline's trained sound types: 3 types/.test(await text(page, '#lipModelNote')),
    await text(page, '#lipModelNote'));
  await page.click('#lip [data-close]');

  // a file where the training was pasted under the old text still works (that happened once)
  page.gh.files['voice-model.json'].content = JSON.stringify({ version: 0, note: 'old' }) + '\n' + JSON.stringify(second);
  await page.evaluate(() => window.__echo.loadProductModel());
  await sleep(200);
  check('a pasted-under file still gives phones the training', (await page.evaluate(() => window.__echo.voiceModelSource)) === 'product');

  // remove it again
  await openLab(page);
  await page.click('#removeProductBtn');
  await page.click('#removeProductBtn');
  for (let i = 0; i < 30 && !/^Removed/.test(await text(page, '#transferNote')); i++) await sleep(150);
  check('Remove puts the "no training" file back', JSON.parse(page.gh.files['voice-model.json'].content).version === 0 && /built-in rule/.test(await text(page, '#productNow')), await text(page, '#transferNote'));
  // (404s are the fake GitHub's "no file yet" answers)
  check('no JavaScript errors (password and sending)', page.errors.filter(e => !noise(e) && !/status of (401|404)/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 3d. Speech practice: camera mouth shapes, voice loudness and pitch, "say it" ----------
{
  const page = await phonePage();
  await page.ctx.overridePermissions(BASE, ['microphone', 'camera']);
  await page.goto(BASE + 'speak.html', { waitUntil: 'networkidle0' });
  check('speech practice page opens with three practices', await page.evaluate(() => !!window.__speak) && (await page.$$('[data-tab]')).length === 3);
  check('it says it is a helper, not a speech therapist, and speaking is a choice', /not a speech therapist/.test(await text(page, '.lab-head')) && /your choice/.test(await text(page, '.lab-head')));

  // the real face model loads with the camera (Chrome's test camera has no face in it)
  await page.click('#camBtn');
  let seen = '';
  for (let i = 0; i < 80; i++) { seen = await text(page, '#matchWords'); if (/Can't see your face/.test(seen) || /couldn't load/.test(await text(page, '#speakStatus'))) break; await sleep(250); }
  check('camera on: the face model loads and says when it can\'t see a face', /Can't see your face/.test(seen), seen + ' / ' + await text(page, '#speakStatus'));
  await page.click('#camBtn');

  // mouth shapes, with the face model's answers given directly
  const mouth = await page.evaluate(() => {
    const S = window.__speak;
    S.pickShape('oo');
    const wrong = S.onFace({ jawOpen: 0.6, mouthPucker: 0.05 }, 0);
    const wrongWords = document.getElementById('matchWords').textContent;
    let buzzes = 0;
    navigator.vibrate = () => { buzzes++; return true; };
    for (let t = 0; t <= 1200; t += 100) S.onFace({ jawOpen: 0.1, mouthPucker: 0.7 }, 10000 + t);
    return { wrong: wrong.score, wrongWords, buzzes, done: document.getElementById('shapeDone').textContent, held: S.progress.shapes.oo };
  });
  check('a wrong mouth shape gets a plain tip', mouth.wrong < 0.5 && /^Almost: /.test(mouth.wrongWords), mouth.wrongWords);
  check('holding the right shape for a second buzzes and counts it', mouth.buzzes === 1 && /Well done/.test(mouth.done) && mouth.held === 1 && /Held\. Well done/.test(await text(page, '#matchWords')), JSON.stringify(mouth));
  await shot(page, '17-speak-mouth');

  // voice: loudness band and pitch shape
  await page.click('[data-tab="voice"]');
  const voice = await page.evaluate(() => {
    const S = window.__speak;
    navigator.vibrate = () => true;
    let t = 0;
    for (let i = 0; i < 40; i++) S.onVoice(0.003, 0, t += 43);             // a quiet room
    const quiet = document.getElementById('loudWords').textContent;
    for (let i = 0; i < 20; i++) S.onVoice(0.05, 150 + i * 5, t += 43);  // a voice going up
    const good = document.getElementById('loudWords').textContent;
    for (let i = 0; i < 20; i++) S.onVoice(0.003, 0, t += 43);           // pause: the phrase ends
    return { quiet, good, pitch: document.getElementById('pitchWords').textContent };
  });
  check('voice: the bar says when your voice is easy to hear', /No voice yet/.test(voice.quiet) && /Good, easy to hear/.test(voice.good), JSON.stringify(voice));
  check('voice: after a phrase it says the pitch went up like a question', /went up at the end/.test(voice.pitch), voice.pitch);
  await shot(page, '18-speak-voice');

  // say it
  await page.click('[data-tab="say"]');
  await page.select('#sayList', 'questions');
  const say = await page.evaluate(() => {
    const S = window.__speak;
    navigator.vibrate = () => true;
    S.state.lastShape = { shape: 'rising' };
    const r = S.onHeard('are you coming');
    return { score: r.score, result: document.getElementById('sayResult').textContent, pitch: document.getElementById('sayPitch').textContent };
  });
  check('say it: understood words are marked, and a rising question is praised', say.score === 1 && /All understood/.test(say.result) && /went up at the end/.test(say.pitch), JSON.stringify(say));
  const miss = await page.evaluate(() => { document.getElementById('sayNext').click(); window.__speak.state.lastShape = null; window.__speak.onHeard('it'); return document.getElementById('sayResult').textContent; });
  check('say it: words not understood are marked with what to try', /is, ready/.test(miss.replace(/\s+/g, ', ').replace(/,\s*,/g, ',')) || /Not understood yet|Mostly understood/.test(miss), miss);
  await shot(page, '19-speak-say');
  check('progress is listed', /Mouth shapes held: oo ×1/.test(await text(page, '#progress')) && /Questions where your voice went up: 1/.test(await text(page, '#progress')), await text(page, '#progress'));

  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => {
    const out = [];
    for (const t of ['mouth', 'voice', 'say']) {
      window.__speak.showTab(t);
      out.push(...(await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => `${t} ${x.id}: ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
    }
    return out;
  });
  check('no WCAG AA problems in speech practice', ax.length === 0, ax.join(' | '));
  check('no JavaScript errors (speech practice)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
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
