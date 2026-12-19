// End-to-end checks in real Chrome for the newer parts: private captions (Whisper on the phone, fed real
// speech through a fake microphone), catch me up, linked phones, the field test and the judge pages. Usage: node tests/e2e-demo.mjs   (screenshots go to test-output/)
// BASE_URL=https://rubberly.github.io/echolens/ checks the live site.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test-output');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = process.env.BASE_URL || `http://localhost:${server.address().port}/`;

const results = [];
function check(name, ok, info = '') { results.push({ name, ok: !!ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
async function newPage(width, height, mobile) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  page.errors = [];
  page.on('pageerror', e => page.errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') page.errors.push('console: ' + m.text()); });
  await ctx.overridePermissions(BASE, ['microphone']);
  page.ctx = ctx;
  // a busy machine sometimes detaches the first navigation of a new context: try once more
  const goto = page.goto.bind(page);
  page.goto = async (url, opts) => { try { return await goto(url, opts); } catch (e) { if (!/detached/i.test(e.message)) throw e; await sleep(1000); return goto(url, opts); } };
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const visible = (page, sel) => page.$eval(sel, el => !el.hidden && el.getClientRects().length > 0).catch(() => false);
const text = (page, sel) => page.$eval(sel, el => el.textContent.trim()).catch(() => '');
const noise = e => /favicon|net::ERR|TensorFlow Lite|XNNPACK|GPU stall|WebGL|Blocked call to navigator.vibrate/i.test(e);
async function waitFor(page, fn, ms = 15000, arg) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await sleep(100); }
  return false;
}

// ---------- 1. Field test: caption accuracy, sound alerts, tester feedback, results ----------
{
  const page = await newPage(390, 844, true);
  await page.goto(BASE + 'test.html', { waitUntil: 'networkidle0' });
  check('field test page opens with a sentence to read', await page.evaluate(() => !!window.__field) && /library/.test(await text(page, '#capTarget')));
  const pct = await page.evaluate(() => window.__field.onHeard('the bus to the library leaves at new'));
  check('captions: counts the words heard right (7 of 8)', pct === 88, String(pct));
  check('…shows each word in green or marked', (await page.$$('#capResult .w-ok')).length === 7 && (await page.$$('#capResult .w-miss')).length === 1);
  await page.select('#capCond', 'noise');
  await page.evaluate(() => window.__field.onHeard('can you pass me the salt please'));
  // a sound trial, fed with the sound model's own labels: two frames of "Doorbell"
  await page.select('#soundTarget', 'doorbell');
  await page.evaluate(async () => { await window.__field.startTrial('doorbell', { fake: true }); for (let i = 0; i < 2; i++) window.__field.pushCategories([{ categoryName: 'Doorbell', score: 0.8 }]); window.__field.endTrial(); });
  check('sound trial: a doorbell is caught, with its delay', /Caught it after/.test(await text(page, '#soundResult')), await text(page, '#soundResult'));
  await page.evaluate(async () => { await window.__field.startTrial('none', { fake: true }); for (let i = 0; i < 2; i++) window.__field.pushCategories([{ categoryName: 'Bark', score: 0.9 }]); window.__field.endTrial(); });
  check('a "nothing" trial counts a false alert', /False alert: Dog barking/.test(await text(page, '#soundResult')), await text(page, '#soundResult'));
  await page.click('#rating label:nth-child(5)');
  await page.type('#comment', 'Arrows help a lot');
  await page.click('#saveFeedback');
  const sum = await text(page, '#results');
  check('results: caption accuracy by room', /Caption accuracy: 94% of words right over 2 sentences/.test(sum) && /TV or music on: 100%/.test(sum), sum);
  check('results: sound hit rate and false alerts', /caught 100% of 1 test sounds/.test(sum) && /False alerts in normal room noise: 1 in 1/.test(sum), sum);
  check('results: tester rating and comments', /usefulness 5 out of 5/.test(sum) && /Arrows help a lot/.test(sum), sum);
  await page.reload({ waitUntil: 'networkidle0' });
  check('results are kept on the phone', (await page.evaluate(() => window.__field.trials.length)) === 5);
  await shot(page, '38-field-test');
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in the field test', ax.length === 0, ax.join(' | '));
  check('no JavaScript errors (field test)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 2. Pitch page, slides, report, judge practice ----------
const sample = [
  { kind: 'caption', cond: 'quiet', score: 0.95, tester: 'T1', at: 1 }, { kind: 'caption', cond: 'noise', score: 0.7, tester: 'T2', at: 2 },
  { kind: 'sound', target: 'doorbell', alerts: ['doorbell'], latencyMs: 1500, tester: 'T1', at: 3 }, { kind: 'sound', target: 'alarm', alerts: [], latencyMs: null, tester: 'T2', at: 4 },
  { kind: 'feedback', rating: 5, comment: 'The arrows are great', tester: 'T1', at: 5 },
];
{
  const page = await newPage(1280, 900, false);
  await page.goto(BASE + 'pitch.html', { waitUntil: 'networkidle0' });
  check('pitch page: headline, app screens, diagram and model card', /See every voice/.test(await text(page, 'h1')) && (await page.$$eval('.screens img', is => is.filter(i => i.complete && i.naturalWidth > 0).length)) === 3 && (await page.$$('.model-card tbody tr')).length === 10 && await page.$eval('.diagram', i => i.complete && i.naturalWidth > 0));
  check('pitch page: before field tests, a clear "under way" note (no made-up numbers)', /under way/.test(await text(page, '#results')));
  await page.evaluate(t => localStorage.setItem('echolens.fieldtest', JSON.stringify(t)), sample);
  await page.reload({ waitUntil: 'networkidle0' });
  const res = await text(page, '#results');
  check('pitch page: field-test results become tiles and bar charts', /83%/.test(res) && /50%/.test(res) && (await page.$$('.bar-row')).length === 4 && /The arrows are great/.test(res), res.slice(0, 200));
  check('pitch page: QR codes for the mall, app and page', (await page.$$('.qrs img')).length === 3);
  // the 3D phone on the app's home page
  {
    const hp = await browser.newPage(); await hp.setViewport({ width: 1366, height: 900 });
    await hp.goto(BASE + '?nosw=1&home=1', { waitUntil: 'networkidle0' });
    await hp.waitForSelector('#phone3d .p3', { timeout: 8000 }).catch(() => {});
    check('home page: a 3D phone with four buttons', (await hp.$$('#phone3d .p3-slice')).length > 8 && (await hp.$$('#phone3d .p3-try')).length === 4);
    check('home page: the phone\'s captions start at the top of its screen', await hp.$eval('#phone3d .p3-lines', l => l.children.length >= 3 && l.firstElementChild.getBoundingClientRect().top - l.getBoundingClientRect().top < 20));
    for (const [w, hh] of [[375, 667], [915, 412], [820, 1180], [1920, 1080]]) {
      await hp.setViewport({ width: w, height: hh }); await sleep(250);
      const fit = await hp.evaluate(() => { const r = document.querySelector('#phone3d .p3').getBoundingClientRect(); return document.querySelector('#welcome .steps').scrollWidth <= innerWidth && r.left >= -1 && r.right <= innerWidth + 1; });
      check(`home page fits a ${w}x${hh} screen, phone and all`, fit);
    }
    await hp.setViewport({ width: 1366, height: 900 }); await sleep(250);
    await (await hp.$$('#phone3d .p3-try'))[0].click(); await sleep(300);
    check('home page: "Ring the doorbell" pops the alert on the phone', /Someone at the door/.test(await text(hp, '#phone3d .p3-alert')) && !(await hp.$eval('#phone3d .p3-alert', e => e.hidden)));
    const tip = await (await hp.$('.home-small')).boundingBox();
    await hp.mouse.click(tip.x + tip.width / 2, tip.y + 30); await sleep(700);
    check('home page: a click near the headline shows up on the phone as a [sound]', /\[knock\]/.test(await text(hp, '#phone3d .p3-lines')));
    await hp.waitForSelector('#privFlow input', { timeout: 5000 }).catch(() => {});
    await hp.evaluate(() => document.getElementById('privFlow').scrollIntoView());
    await hp.click('#privFlow input'); await sleep(200);
    check('home page: the Private captions switch shows speech staying on the phone', await hp.$eval('#privFlow', e => e.classList.contains('private')) && /never|Nothing you hear leaves/.test(await text(hp, '#privFlow .flow-note')));
    await hp.close();
  }
  // Try it right here: who said it, sounds, catch me up
  const ptabs = await page.$$('#pitchPlay .pl-tab');
  check('pitch page: four hands-on demos', ptabs.length === 4);
  await ptabs[1].click(); await (await page.$$('#pitchPlay .pl-person'))[1].click(); await sleep(150);
  check('demo: tapping Jordan shows their line with name and direction', /JORDAN:.*on your left/.test(await text(page, '#pitchPlay .pl-room-log')));
  await ptabs[2].click(); await (await page.$$('#pitchPlay .pl-sounds button'))[1].click(); await sleep(150);
  check('demo: smoke alarm asks "I\'ve seen it"', /I've seen it/.test(await text(page, '#pitchPlay .pl-phone')));
  await page.click('#pitchPlay .pl-phone .primary'); await sleep(100);
  await ptabs[3].click(); await page.click('#pitchPlay .pl-recap button'); await sleep(150);
  check('demo: catch me up finds the question for Sam', /ASKED YOU[\s\S]*Sam, can you bring/i.test(await text(page, '#pitchPlay .pl-recap-out')));
  await ptabs[0].click();
  await shot(page, '41-pitch');
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems on the pitch page', ax.length === 0, ax.join(' | '));
  check('no JavaScript errors (pitch)', page.errors.filter(e => !noise(e) && !/split-demo|404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}
{
  const page = await newPage(1280, 720, false);
  await page.goto(BASE + 'slides.html', { waitUntil: 'networkidle0' });
  const n = await page.evaluate(() => window.__deck.count);
  check('slides: an 11-slide deck', n === 11, String(n));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  check('slides: arrow keys move, and the slide number is in the address', await page.evaluate(() => window.__deck.index) === 2 && /#3$/.test(page.url()));
  await page.keyboard.press('n');
  check('slides: N shows speaker notes', await visible(page, '#notes') && /Notes, slide 3/.test(await text(page, '#notes')));
  await page.evaluate(() => window.__deck.show(5));
  await shot(page, '42-slides-ai');
  check('no JavaScript errors (slides)', page.errors.filter(e => !noise(e) && !/split-demo|404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}
{
  const page = await newPage(1100, 900, false);
  await page.goto(BASE + 'report.html', { waitUntil: 'networkidle0' });
  const visiblePages = () => page.$$eval('.page', ps => ps.filter(p => !p.hidden).length);
  check('report: a title page plus 10 pages, in the 2027 sections, with a space to write in each', await visiblePages() === 11 && (await page.$$('.write')).length >= 10
    && await page.evaluate(() => ['Summary', 'The Objective', 'The Solution', 'Safety', 'Learning Achievements', 'Next Steps', 'References and Acknowledgements'].every(t => [...document.querySelectorAll('.page:not([hidden]) h2')].some(h => h.textContent.includes(t)))));
  await page.select('#trackSel', 'trailblazer'); await sleep(100);
  check('report: the Trailblazer switch adds "Research Supporting the Novel Approach" and still prints 11 pages', await visiblePages() === 11 && await page.$eval('.novel-page', e => !e.hidden) && /Trailblazer/.test(await text(page, '.track-name')));
  await page.select('#trackSel', 'standard'); await sleep(100);
  await page.emulateMediaType('print');
  const small = await page.evaluate(() => [...document.querySelectorAll('.page p, .page li, .page td, .page th')].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length);
  check('report: no text under 12 point when printed', small === 0, `${small} small`);
  // each section is one printed page: it must fit inside a letter page's printable area (8.5 x 11 in, 0.7 in margins)
  await page.setViewport({ width: Math.round(7.1 * 96), height: 900 });
  const tall = await page.evaluate(() => [...document.querySelectorAll('.page:not([hidden])')].map(el => Math.round(el.getBoundingClientRect().height)));
  check('report: every section fits on one printed page, so the PDF is 11 pages (title + 10)', tall.length === 11 && tall.every(h => h <= 9.6 * 96), tall.join(', '));
  check('no JavaScript errors (report)', page.errors.filter(e => !noise(e) && !/404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}
{
  const page = await newPage(390, 844, true);
  await page.goto(BASE + 'qa.html', { waitUntil: 'networkidle0' });
  check('judge practice: 32 questions', await page.evaluate(() => window.__qa.count) === 32 && (await page.$$('#qaList li')).length === 32);
  await page.click('#qaShow');
  check('…the answer shows when asked, with where to look', await visible(page, '#qaA') && /Where to look/.test(await text(page, '#qaA')));
  await page.click('#qaKnew');
  check('…and "I knew it" counts and moves on', /Question 2 of 32/.test(await text(page, '#qaNum')) && /1 of 32/.test(await text(page, '#qaScore')));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in judge practice', ax.length === 0, ax.join(' | '));
  await page.ctx.close();
}

// ---------- 3. Field test results go to the site with the lab password ----------
if (!process.env.BASE_URL) {
  const page = await newPage(390, 844, true);
  let box = null, put = null;
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    if (u.endsWith('/lab-key.json')) return box ? req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(box) }) : req.respond({ status: 404, body: '' });
    if (u.startsWith('https://api.github.com/')) {
      const cors = { 'Access-Control-Allow-Origin': '*' };
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,PUT' } });
      if (req.method() === 'GET') return req.respond({ status: 404, headers: cors, contentType: 'application/json', body: '{}' });
      if (req.method() === 'PUT') { put = { url: u, auth: req.headers().authorization, body: JSON.parse(req.postData()) }; return req.respond({ status: 201, headers: cors, contentType: 'application/json', body: '{}' }); }
    }
    req.continue();
  });
  await page.goto(BASE + 'test.html', { waitUntil: 'networkidle0' });
  box = await page.evaluate(async () => (await import('./sitewrite.js')).lockToken('github_pat_TEST', 'testhost', 1000));
  await page.evaluate(t => localStorage.setItem('echolens.fieldtest', JSON.stringify(t)), sample.map(t => ({ ...t, heard: 'private words' })));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.type('#pubPass', 'wrongpass'); await page.click('#pubBtn');
  check('sending results: a wrong password is refused', await waitFor(page, () => /isn't the lab password/.test(document.getElementById('pubNote').textContent), 8000) && !put);
  await page.$eval('#pubPass', el => { el.value = ''; }); await page.type('#pubPass', 'testhost'); await page.click('#pubBtn');
  check('sending results: the right password writes field-results.json', await waitFor(page, () => /Sent/.test(document.getElementById('pubNote').textContent), 8000) && /field-results\.json$/.test(put && put.url) && put.auth === 'Bearer github_pat_TEST', put && put.url);
  const sent = put ? JSON.parse(Buffer.from(put.body.content, 'base64').toString()) : { trials: [] };
  check('…with scores only: no heard words, no comments unless ticked', sent.trials.length === 5 && !JSON.stringify(sent).includes('private words') && !JSON.stringify(sent).includes('The arrows are great') && put.body.branch === 'pages');
  await page.ctx.close();
}

// ---------- 4. The slides work offline after the app has been opened once (venue Wi-Fi fails) ----------
if (!process.env.BASE_URL) {
  const page = await newPage(1280, 720, false);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' }); await sleep(800);
  await page.setOfflineMode(true);
  let ok = false;
  try { await page.goto(BASE + 'slides.html', { waitUntil: 'domcontentloaded' }); ok = await waitFor(page, () => !!window.__deck, 8000); } catch { ok = false; }
  check('the slides open with no internet too', ok);
  await page.ctx.close();
}

// ---------- 5. Private captions: Whisper on the phone, with real speech through the microphone ----------
{
  const wav = path.join(ROOT, 'tests/audio/speech.wav'); // "Can you meet me at the library at three o'clock tomorrow? ..."
  const b2 = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] });
  const ctx = await b2.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.errors = [];
  page.on('pageerror', e => page.errors.push('pageerror: ' + e.message));
  const sent = [];
  page.on('request', r => { const u = r.url(); if (r.method() !== 'GET' || /speech|google\.com\/|googleapis\.com\/(?!css)/.test(u) && !/mediapipe|yamnet|fonts/.test(u)) sent.push(r.method() + ' ' + u); });
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, names: ['Sam'] })));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#settingsBtn');
  await page.click('[data-engine-pick="phone"]');
  check('Settings: "Private, on this phone" can be picked, and it says what it means', await page.$eval('[data-engine-pick="phone"]', b => b.getAttribute('aria-checked')) === 'true' && /never sent anywhere|Nothing is sent|Downloading|ready/i.test(await text(page, '#engineNote')), await text(page, '#engineNote'));
  check('…the speech AI downloads once, with progress', await waitFor(page, () => window.__echo.asr.state === 'ready', 120000), await text(page, '#engineNote'));
  check('…then says it is ready and private', /Ready\. Whisper/.test(await text(page, '#engineNote')));
  await page.keyboard.press('Escape');
  const t0 = Date.now();
  await page.click('#mainBtn');
  const heard = await waitFor(page, () => /library/i.test(document.getElementById('lines').textContent) && /tomorrow/i.test(document.getElementById('lines').textContent), 90000);
  const lines = await text(page, '#lines');
  check('private captions: real speech becomes the right words, on the phone', heard, `${((Date.now() - t0) / 1000).toFixed(0)} s: ${lines.slice(0, 120)}`);
  check('…the browser\'s online speech service is never started', await page.evaluate(() => window.__echo.state.recog === null && window.__echo.state.asrOn === true));
  check('…and no audio is sent anywhere', sent.length === 0, sent.slice(0, 3).join(' | '));
  // the recording plays on a loop, like someone talking nonstop: after 25 more seconds it must still be keeping up
  await sleep(25000);
  const st = await page.evaluate(() => ({ ...window.__echo.asr.stats, waiting: window.__echo.asr.queue.reduce((a, q) => a + q.length, 0) / 16000 }));
  check('…keeps up with nonstop talking: nothing skipped, little waiting', st.dropped === 0 && st.waiting < 15 && st.runs >= 2,
    `${st.utterances} utterances in ${st.runs} runs, ${(st.ms / 1000).toFixed(1)} s of work for ${st.seconds.toFixed(1)} s of sound, ${st.waiting.toFixed(1)} s waiting`);
  await shot(page, '50-private-captions');
  check('no JavaScript errors (private captions)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await b2.close();
}

// ---------- 6. Catch me up ----------
{
  const page = await newPage(390, 844, true);
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, names: ['Sam'] })));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#recapBtn');
  check('catch me up with nothing said yet: says so plainly', /Nothing has been said yet/.test(await text(page, '#recapBody')));
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    for (const t of ['Okay everyone, the science fair is next Friday at 6 pm.', 'Um yeah.', 'Sam, can you bring the poster board?',
      'Each group needs a title and three photos of the experiment.', 'The judges will ask about the experiment results.', 'I think ours is the best experiment.']) window.__echo.onFinal(t, 0.9);
  });
  await page.click('#recapBtn');
  const body = await text(page, '#recapBody');
  check('catch me up: what you were asked comes first', /Asked you\s*Sam, can you bring the poster board\?/i.test(body), body.slice(0, 100));
  check('…then plans and times, then the main points (no filler)', /Plans, times[^]*Friday at 6 pm[^]*Main points[^]*three photos/i.test(body) && !/Um yeah/.test(body));
  check('…with how long and what it was about', /6 lines in about 1 min · about experiment/.test(await text(page, '#recapMeta')), await text(page, '#recapMeta'));
  await shot(page, '51-catch-up');
  await page.click('#recapNotes'); await sleep(300);
  const notes = await page.evaluate(() => window.__echoLastNotes);
  check('class notes: one tap saves the recap and every line as a page', notes && /Questions asked[^]*poster board[^]*Everything that was said[^]*Um yeah/.test(notes.html) && /Saved to Downloads/.test(await text(page, '#recapNotes')));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document.getElementById('recapDlg'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in catch me up', ax.length === 0, ax.join(' | '));
  await page.keyboard.press('Escape');
  // away for a while: the card offers a recap of just that time
  await page.evaluate(() => { const e = window.__echo; e.away.leave(Date.now() - 120000); e.away.note({ kind: 'line', at: Date.now() - 60000 }); e.cameBack(); });
  await page.click('#awayRecap');
  check('"While you were away" offers a recap of just that time', /While you were away/.test(await text(page, '#recapTitle')));
  check('no JavaScript errors (catch me up)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 7. Link phones: two phones in one room ----------
{
  const ctx = await browser.createBrowserContext();
  const mk = async () => { const p = await ctx.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); return p; };
  const teacher = await mk(), student = await mk();
  await ctx.overridePermissions(BASE, ['microphone']);
  for (const p of [teacher, student]) {
    await p.goto(BASE + '?nosw=1&linkTransport=local', { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, soundAlerts: false, names: ['Sam'] })));
    await p.reload({ waitUntil: 'networkidle0' });
  }
  await teacher.bringToFront();
  await teacher.click('#linkBtn');
  await teacher.$eval('#linkName', e => { e.value = ''; }); await teacher.type('#linkName', 'Ms. Park');
  await teacher.click('#linkStart');
  check('link phones: starting a room shows a 6-letter code to read out', await waitFor(teacher, () => /^[A-Z2-9]{3} [A-Z2-9]{3}$/.test(document.getElementById('linkShowCode').textContent), 5000), await text(teacher, '#linkShowCode'));
  const code = await teacher.evaluate(() => window.__echo.room.code);
  await student.bringToFront();
  await student.click('#linkBtn');
  await student.type('#linkCode', code.toLowerCase().replace(/(...)/, '$1 '));
  await student.click('#linkJoin');
  check('…the other phone joins with the code (typed in any case, with a space)', await waitFor(student, () => window.__echo.room.names.includes('Ms. Park'), 5000), await text(student, '#linkPeers'));
  await shot(student, '52-link-joined');
  await teacher.bringToFront();
  check('…and both see who is linked', await waitFor(teacher, () => /Linked with Sam/.test(document.getElementById('linkPeers').textContent), 5000) && /Linked 2/.test(await text(teacher, '#linkBtn')));
  // sound training goes to linked phones, phone to phone (no GitHub): asked first, then used
  await teacher.evaluate(async () => window.__echo.room.sendTraining(JSON.parse(await (await fetch('voice-model.json')).text())));
  await student.bringToFront();
  const wasOpen = await student.evaluate(() => { const d = document.getElementById('linkDlg'); const o = d.open; if (!o) d.showModal(); return o; }); await sleep(200);
  check('linked phones: shared sound training arrives, and the phone asks before using it', await waitFor(student, () => /shared sound training/.test(document.getElementById('linkOfferText').textContent) && !document.getElementById('linkOffer').hidden, 5000), await text(student, '#linkOfferText'));
  await student.click('#linkOfferUse');
  check('…and after "Use it", this phone uses that training', await waitFor(student, () => { try { return JSON.parse(localStorage.getItem('echolens.voiceModel')).classes.includes('Talking'); } catch { return false; } }, 3000));
  if (!wasOpen) await student.evaluate(() => document.getElementById('linkDlg').close());
  await teacher.bringToFront();
  await teacher.keyboard.press('Escape');
  await teacher.evaluate(() => { window.__echo.state.lineLevel = 0.2; window.__echo.onFinal('Open your books to page forty two.', 0.9); });
  await student.bringToFront();
  await student.keyboard.press('Escape');
  check('what the teacher\'s phone hears shows on the student\'s phone, with her name', await waitFor(student, () => /Ms\. Park\s*Open your books to page forty two/.test(document.getElementById('lines').textContent), 5000), await text(student, '#lines'));
  await student.evaluate(() => { window.__echo.state.lineLevel = 0.01; window.__echo.onFinal('open your books to page 42', 0.9); });
  await sleep(500);
  const sLines = await student.$$eval('#lines .line', ls => ls.map(l => l.textContent));
  check('the same words heard by both phones show once', sLines.length === 1, sLines.join(' | '));
  await student.click('#replyBtn'); await student.type('#replyText', 'Which page?'); await student.click('#bigBtn');
  await student.keyboard.press('Escape');
  await teacher.bringToFront();
  check('what the deaf student types shows on the teacher\'s phone', await waitFor(teacher, () => /Sam \(typed\)\s*Which page\?/.test(document.getElementById('lines').textContent), 5000), await text(teacher, '#lines'));
  const tLines = await teacher.$$eval('#lines .line', ls => ls.length);
  check('…and the student\'s quieter copy of the teacher was never sent back', tLines === 2, String(tLines));
  await student.bringToFront();
  await student.click('#recapBtn');
  check('catch me up says who talked, by name', /Ms\. Park/.test(await text(student, '#recapMeta')), await text(student, '#recapMeta'));
  await student.keyboard.press('Escape');
  await student.click('#linkBtn');
  await student.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await student.evaluate(async () => (await window.axe.run(document.getElementById('linkDlg'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in link phones', ax.length === 0, ax.join(' | '));
  await student.click('#linkLeave');
  await teacher.bringToFront();
  check('leaving the room tells the other phone', await waitFor(teacher, () => /Waiting for other phones/.test(document.getElementById('linkPeers').textContent) || window.__echo.room.peers.size === 0, 5000));
  check('no JavaScript errors (link phones)', [...teacher.errors, ...student.errors].filter(e => !noise(e)).length === 0, [...teacher.errors, ...student.errors].join(' | '));
  await ctx.close();
}

// translated captions, Spanish screens and the accuracy lab
{
  const page = await newPage(390, 844, true);
  await page.evaluateOnNewDocument(() => {
    window.Translator = { availability: async () => 'available', create: async () => ({ translate: async t => 'EN: ' + t }) };
  });
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, language: 'es-MX', translateTo: 'en' })));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => window.__echo.onFinal('La feria de ciencias es el viernes.', 0.9));
  check('translate captions: every language is offered (speech: 80+, translate into: 70+)', await page.$eval('#langSelect', e => e.options.length) >= 80 && await page.$eval('#transSelect', e => e.options.length) >= 70);
  check('translate captions: the translation is the caption, the original sits under it',
    await waitFor(page, () => { const l = document.querySelector('#lines .line:last-child'); return l && /^EN: La feria/.test(l.querySelector('.txt').textContent) && /La feria de ciencias/.test(l.querySelector('.orig').textContent); }, 5000));
  const det = await newPage(390, 844, true);
  await det.evaluateOnNewDocument(() => {
    window.Translator = { availability: async () => 'available', create: async (o) => ({ translate: async t => `${o.sourceLanguage}>${o.targetLanguage}: ` + t }) };
    window.LanguageDetector = { create: async () => ({ detect: async t => [{ detectedLanguage: /feria|viernes/.test(t) ? 'es' : 'en', confidence: 0.95 }] }) };
  });
  await det.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await det.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, language: 'en-US', translateTo: 'en' })));
  await det.reload({ waitUntil: 'networkidle0' });
  await det.evaluate(() => window.__echo.onFinal('Okay everyone, sit down please.', 0.9));
  await sleep(2800); // a pause: the next words are a new line
  await det.evaluate(() => window.__echo.onFinal('La feria de ciencias es el viernes.', 0.9));
  check('translate captions: each line\'s language is detected (a Spanish line on an English phone is translated, English stays)',
    await waitFor(det, () => { const ls = [...document.querySelectorAll('#lines .line .txt')].map(x => x.textContent); return ls.some(t => /^es>en: La feria/.test(t)) && ls.some(t => /^Okay everyone/.test(t)); }, 5000));
  await det.ctx.close();
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, uiLang: 'es' })));
  await page.reload({ waitUntil: 'networkidle0' }); await sleep(500);
  const lbl = await page.$eval('#settingsBtn', e => e.getAttribute('aria-label'));
  check('Spanish screens: the app\'s own buttons are in Spanish', /Ajustes/.test(lbl), lbl);
  await page.evaluate(() => window.__echo.onFinal('Hello, the bus leaves at noon.', 0.9));
  check('…but the captions stay exactly as people said them', /Hello, the bus leaves at noon/.test(await text(page, '#lines')));
  await page.goto(BASE + '?nosw=1&home=1', { waitUntil: 'networkidle0' }); await sleep(600);
  check('…and the home page is in Spanish, with a button back to English', !/Captions for the room/.test(await text(page, '#wTitle')) && await visible(page, '.home-lang[data-ui-lang="en"]'), await text(page, '#wTitle'));
  check('no JavaScript errors (translation, Spanish)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();

  const acc = await newPage(1200, 900, false);
  await acc.evaluateOnNewDocument(() => {
    window.__echoFakeASR = async () => 'the bus to the library leaves at noon';
    window.__echoFakeYamnet = (x) => [{ classifications: [{ categories: [{ categoryName: x.some(v => Math.abs(v) > 0.3) ? 'Smoke detector, smoke alarm' : 'Silence', score: 0.9 }] }] }];
  });
  await acc.goto(BASE + 'accuracy.html', { waitUntil: 'networkidle0' });
  check('accuracy lab: opens with the 50 test recordings and the last saved run', await waitFor(acc, () => window.__accReady, 10000) && /50 test recordings/.test(await text(acc, '#accStatus')) && await visible(acc, '#accSaved'));
  await acc.click('#capRun');
  check('accuracy lab: the caption test scores every recording in every room', await waitFor(acc, () => /done: 150 recordings/.test(document.getElementById('accStatus').textContent), 120000), await text(acc, '#accStatus'));
  check('…with word accuracy by room and by voice, and the fairness gap', (await acc.$$('#capOut .acc-bar')).length === 3 && (await acc.$$('#fairOut .acc-bar')).length === 5 && /Gap|within/.test(await text(acc, '#fairOut')));
  await acc.click('#sndRun');
  check('accuracy lab: the sound test counts catches and false alerts', await waitFor(acc, () => /Sound test done/.test(document.getElementById('accStatus').textContent), 60000) && /caught/.test(await text(acc, '#sndOut')));
  check('…and the results can be downloaded', !(await acc.$eval('#csvBtn', e => e.disabled)));
  await acc.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await acc.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in the accuracy lab', ax.length === 0, ax.join(' | '));
  await shot(acc, '80-accuracy');
  check('no JavaScript errors (accuracy lab)', acc.errors.filter(e => !noise(e)).length === 0, acc.errors.join(' | '));
  await acc.ctx.close();

  const pitch = await newPage(1280, 900, false);
  await pitch.goto(BASE + 'pitch.html', { waitUntil: 'networkidle0' });
  check('project page: shows the measured accuracy, by room and by voice', await waitFor(pitch, () => document.querySelectorAll('#measured .acc-bar').length >= 8, 8000));
  await pitch.ctx.close();
}

// training inside the app: tap the logo 10 times, then the lab password
if (!process.env.BASE_URL) {
  const page = await newPage(1280, 900, false);
  let box = null, keyPut = null, lockFile = null;
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.url().split('?')[0].endsWith('/lab-lock.json')) return lockFile ? req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(lockFile) }) : req.respond({ status: 404, body: '' });
    if (!req.url().startsWith('https://api.github.com/') && req.url().split('?')[0].endsWith('/lab-key.json')) return box ? req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(box) }) : req.respond({ status: 404, body: '' });
    if (req.url().startsWith('https://api.github.com/')) {
      const cors = { 'Access-Control-Allow-Origin': '*' };
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,PUT' } });
      if (req.method() === 'PUT') { keyPut = { url: req.url(), body: JSON.parse(req.postData()) }; return req.respond({ status: 201, headers: cors, contentType: 'application/json', body: '{}' }); }
      if (/lab-key\.json/.test(req.url())) return req.respond({ status: 200, headers: cors, contentType: 'application/json', body: '{"sha":"abc"}' }); // it's on the site already
      return req.respond({ status: 404, headers: cors, contentType: 'application/json', body: '{}' });
    }
    req.continue();
  });
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true })));
  await page.reload({ waitUntil: 'networkidle0' });
  box = await page.evaluate(async () => (await import('./sitewrite.js')).lockToken('github_pat_TEST', 'labpass123', 1000));
  // the first tap opens the home page; the next taps land on the home page's logo, wherever it sits
  for (let i = 0; i < 4; i++) { await page.evaluate(() => (document.querySelector('#welcome[open] .home-brand') || document.getElementById('homeBtn')).click()); await sleep(60); }
  check('training: a few logo taps just open the home page', !(await page.$eval('#trainGate', d => d.open)));
  for (let i = 0; i < 6; i++) { await page.evaluate(() => (document.querySelector('#welcome[open] .home-brand') || document.getElementById('homeBtn')).click()); await sleep(60); }
  check('training: 10 taps on the logo open a small password box', await page.$eval('#trainGate', d => d.open));
  await page.type('#trainPass', 'nope-nope'); await page.click('#trainGo');
  check('…a wrong password is refused', await waitFor(page, () => /Wrong password/.test(document.getElementById('trainGateNote').textContent), 8000) && !(await page.$eval('#trainDlg', d => d.open)));
  await page.$eval('#trainPass', el => { el.value = ''; }); await page.type('#trainPass', 'labpass123'); await page.click('#trainGo');
  check('…the lab password opens the training lab inside the app, already unlocked', await waitFor(page, () => document.getElementById('trainDlg').open, 8000) &&
    await waitFor(page, () => { const d = document.getElementById('trainFrame').contentDocument; return d && d.body.classList.contains('in-app') && !d.getElementById('labContent').hidden; }, 10000));
  // change the password from inside the lab
  const lab = page.frames().find(f => /lab\.html/.test(f.url()));
  await lab.type('#newPass', 'newpass456'); await lab.type('#newPass2', 'newpass456'); await lab.click('#passChangeBtn');
  check('…the lab password can be changed there', await waitFor(page, () => /Changed/.test(document.getElementById('trainFrame').contentDocument.getElementById('passChangeNote').textContent), 15000) && /lab-key\.json$/.test(keyPut && keyPut.url));
  box = keyPut ? JSON.parse(Buffer.from(keyPut.body.content, 'base64').toString()) : null;
  check('…after which the new password opens the same key and the old one doesn\'t', box &&
    await page.evaluate(async () => (await import('./sitewrite.js')).openSiteKey('newpass456')) === 'github_pat_TEST' &&
    await page.evaluate(async () => { try { await (await import('./sitewrite.js')).openSiteKey('labpass123'); return false; } catch { return true; } }));
  // what the lab trains is saved for this app: closing the training switches it on here at once
  await page.evaluate(async () => localStorage.setItem('echolens.voiceModel', await (await fetch('voice-model.json')).text()));
  await page.click('#trainDlg [data-close]');
  check('…and what was trained is on in this app straight away', await waitFor(page, () => /new training is on/.test(document.body.textContent), 4000));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  await page.evaluate(() => { document.getElementById('trainPass').value = ''; document.getElementById('trainGate').showModal(); });
  const ax = await page.evaluate(async () => (await window.axe.run(document.getElementById('trainGate'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => v.id));
  check('no WCAG AA problems in the training password box', ax.length === 0, ax.join(' | '));
  // no GitHub key at all: the password's hash (lab-lock.json) is the lock
  box = null;
  lockFile = await page.evaluate(async () => (await import('./lablock.js')).makeLock('locktest99', 1000));
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  for (let i = 0; i < 10; i++) { await page.evaluate(() => (document.querySelector('#welcome[open] .home-brand') || document.getElementById('homeBtn')).click()); await sleep(60); }
  await page.type('#trainPass', 'wrongpass1'); await page.click('#trainGo');
  check('without GitHub: a wrong password is refused', await waitFor(page, () => /Wrong password/.test(document.getElementById('trainGateNote').textContent), 8000) && !(await page.$eval('#trainDlg', d => d.open)));
  await page.$eval('#trainPass', el => { el.value = ''; }); await page.type('#trainPass', 'locktest99'); await page.click('#trainGo');
  check('without GitHub: the password alone opens the training lab in the app, training stays on this phone',
    await waitFor(page, () => { const d = document.getElementById('trainFrame').contentDocument; return d && !d.getElementById('labContent').hidden && /isn't connected to GitHub/.test(d.getElementById('transferNote').textContent); }, 12000));
  await page.click('#trainDlg [data-close]');
  // asked once per phone: coming back later goes straight to training
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  for (let i = 0; i < 10; i++) { await page.evaluate(() => (document.querySelector('#welcome[open] .home-brand') || document.getElementById('homeBtn')).click()); await sleep(60); }
  check('…and the phone remembers: next time the 10 taps go straight to training, no password', await waitFor(page, () => document.getElementById('trainDlg').open, 6000) && !(await page.$eval('#trainGate', d => d.open)));
  check('…without keeping the password anywhere on the phone', await page.evaluate(() => !JSON.stringify({ ...localStorage }).includes('locktest99')));
  await page.click('#trainDlg [data-close]');
  // 404s are expected here: the app looks for whichever lock the site uses (lab-lock.json or lab-key.json)
  const real = page.errors.filter(e => !noise(e) && !/status of 404/.test(e));
  check('no JavaScript errors (training)', real.length === 0, real.join(' | '));
  await page.ctx.close();
}

// For Deaf people: plain English, Text 911, night guard honesty, captions for files, sign language help
{
  const page = await newPage(390, 844, true);
  await page.evaluateOnNewDocument(() => { window.__echoFakeASR = async () => "It's a piece of cake, but the appointment is postponed."; });
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, plainEnglish: true })));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => window.__echo.onFinal("Let's take a rain check, I'm a bit under the weather.", 0.9));
  const plain = await page.evaluate(() => [...document.querySelectorAll('#lines .plain-note')].map(n => n.textContent).join(' | '));
  check('sign language: idioms in the captions get their meaning', /take a rain check” means: do it another time/.test(plain) && /under the weather” means: a little sick/.test(plain), plain);
  await page.evaluate(() => window.__echo.raiseAlert('alarm'));
  const t911 = await page.evaluate(() => ({ shown: !document.getElementById('alert911').hidden, href: document.getElementById('alert911').href }));
  check('urgent alerts offer "Text 911" with a message saying you are Deaf', t911.shown && /^sms:911/.test(t911.href) && /Deaf/.test(decodeURIComponent(t911.href)), t911.href.slice(0, 80));
  await page.evaluate(() => document.getElementById('alertClose').click());
  await page.evaluate(() => window.__echo.raiseAlert('doorbell'));
  check('…but not on everyday alerts like the doorbell', await page.$eval('#alert911', a => a.hidden));
  await page.evaluate(() => document.getElementById('alertClose').click());
  await page.click('#settingsBtn'); await sleep(300);
  check('night guard says plainly it is not a smoke alarm, and points to strobe alarms', await page.$eval('#smokeWarn', p => /not your smoke alarm/.test(p.textContent) && !!p.querySelector('a[href*="redcross.org"]')));
  check('sign language help: interpreter rights, video relay, interpreters, lessons', await page.$$eval('.sign-links a', as => ['ada.gov', 'fcc.gov', 'rid.org', 'lifeprint.com'].every(d => as.some(a => a.href.includes(d)))));
  // a recording, captioned with the private speech AI (faked here)
  await page.click('#mediaBtn'); await sleep(300);
  const input = await page.$('#mediaFile');
  await input.uploadFile(path.join(ROOT, 'media/eval/david-1.wav'));
  await waitFor(page, () => /Done/.test(document.getElementById('mediaStatus').textContent), 60000);
  const mlines = await page.evaluate(() => ({ s: document.getElementById('mediaStatus').textContent, l: [...document.querySelectorAll('#mediaLines li')].map(li => li.textContent).join(' | '), save: !document.getElementById('mediaSave').disabled }));
  check('captions for a recording: written out with times, idioms explained, ready to save', /0:00/.test(mlines.l) && /piece of cake/.test(mlines.l) && /means: easy/.test(mlines.l) && mlines.save, mlines.s + ' / ' + mlines.l);
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document.getElementById('mediaDlg'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in captions for videos and recordings', ax.length === 0, ax.join(' | '));
  await page.evaluate(() => document.getElementById('mediaDlg').close());
  const ax2 = await page.evaluate(async () => (await window.axe.run(document.getElementById('settings'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in Settings (sign language, warnings)', ax2.length === 0, ax2.join(' | '));
  check('no JavaScript errors (for Deaf people)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// Train my home: anyone, no password, this phone only (the sound AI is faked: each sound has its own scores)
{
  const page = await newPage(390, 844, true);
  await page.evaluateOnNewDocument(() => {
    window.__homeRecSeconds = 2;
    window.__fakeSound = 'quiet';
    const IDX = { quiet: [500, 501], door: [377, 378], fan: [80, 81] };
    window.__echoFakeYamnet = (x) => {
      const loud = Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
      const [i, j] = IDX[window.__fakeSound];
      const NAMES = { 500: 'Silence', 377: 'Doorbell', 80: 'Mechanical fan' };
      return [{ classifications: [{ categories: [{ index: i, categoryName: window.__autoNames ? NAMES[i] : 's' + i, score: 0.9 }, { index: j, categoryName: 's' + j, score: Math.min(0.9, loud * 20) }] }] }];
    };
  });
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true })));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#settingsBtn'); await sleep(300);
  await page.click('#homeTrainBtn'); await sleep(300);
  check('Train my home: opens from Settings, with no password', await page.$eval('#homeTrain', d => d.open) && await page.$eval('#htTrain', b => b.disabled));
  const rec = async (btn, sound) => { await page.evaluate(s => { window.__fakeSound = s; }, sound); await page.click(btn); await waitFor(page, b => !document.getElementById(b).disabled, 15000, btn.slice(1)); await sleep(100); };
  await page.evaluate(() => { document.querySelector('.ht-manual').open = true; });
  await rec('#htQuiet', 'quiet'); await rec('#htQuiet', 'quiet');
  await page.select('#htSound', 'Doorbell or knock');
  await rec('#htSoundRec', 'door'); await rec('#htSoundRec', 'door');
  await page.select('#htIgnore', 'Fan or air conditioning');
  await rec('#htIgnoreRec', 'fan'); await rec('#htIgnoreRec', 'fan');
  const list = await text(page, '#htList');
  check('…records your quiet room, your doorbell and your fan, two of each', /Quiet room: 2/.test(list) && /Doorbell or knock: 2/.test(list) && /Fan or air conditioning: 2/.test(list), list + ' / ' + await text(page, '#htNote'));
  await page.click('#htTrain'); await sleep(500);
  check('…trains on the phone and switches it on', /now knows: .*Doorbell or knock/.test(await text(page, '#htResult')) && await page.$eval('#htUse', c => c.checked));
  check('…keeps only the sound AI\'s scores, never sound', await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('echolens.homeRecs')); return r.length === 6 && r.every(x => Array.isArray(x.frames) && !('samples' in x)); }));
  // automatic: it listens, the sound AI names what it hears, and it trains by itself
  await page.click('#htUndo'); await sleep(200);
  await page.evaluate(() => { window.__homeAutoSeconds = 10; window.__autoNames = true; });
  check('…"Train it for me" is offered and only starts when pressed', await page.$eval('#htAuto', b => /Yes, listen/.test(b.textContent)) && !(await page.evaluate(() => localStorage.getItem('echolens.homeModel'))));
  await page.click('#htAuto');
  for (let i = 0; i < 24; i++) { await page.evaluate(k => { window.__fakeSound = k < 12 ? "door" : "fan"; }, i); await sleep(450); }
  await waitFor(page, () => /Yes, listen/.test(document.getElementById('htAuto').textContent), 20000);
  const auto = await page.evaluate(() => ({ note: document.getElementById('htNote').textContent, result: document.getElementById('htResult').textContent, m: JSON.parse(localStorage.getItem('echolens.homeModel') || 'null') }));
  check('…automatic: listens, labels and trains by itself', auto.m && auto.m.classes.includes('Doorbell or knock') && auto.m.classes.includes('Fan or air conditioning') && /Done/.test(auto.note), auto.note + ' / ' + auto.result);
  await page.click('#htUndo'); await sleep(200);
  check('…and Undo erases it all', await page.evaluate(() => !localStorage.getItem('echolens.homeModel') && JSON.parse(localStorage.getItem('echolens.homeRecs')).length === 0));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document.getElementById('homeTrain'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in Train my home', ax.length === 0, ax.join(' | '));
  check('no JavaScript errors (Train my home)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// Words to know, fixing a line, fixing a saved conversation (December 18)
{
  const page = await newPage(390, 844, true);
  await page.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, myWords: ['Jayden', 'photosynthesis'], saveHistory: true }));
    localStorage.setItem('echolens.history', JSON.stringify([{ id: 1, start: Date.now() - 3600e3, end: Date.now() - 3000e3, lines: 1, text: 'Ms. Park: bring your fizz ed clothes' }]));
  });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => { window.__echo.onFinal('Jaden can you bring the photo synthesis poster', 0.9); });
  await sleep(200);
  check('words to know: "Jaden" and "photo synthesis" are written as the words you added', /Jayden can you bring the photosynthesis poster/.test(await text(page, '#lines')), await text(page, '#lines'));
  await page.evaluate(() => { window.__echo.onFinal('the volcano is due on wensday', 0.9); });
  await sleep(200);
  await page.evaluate(() => [...document.querySelectorAll('#lines .line')].pop().querySelector('.txt').click());
  await sleep(200);
  check('tapping a line opens "Fix this line" with its words', await page.$eval('#fixDlg', d => d.open) && /wensday/.test(await page.$eval('#fixIn', i => i.value)));
  await page.$eval('#fixIn', i => { i.value = 'The volcano is due on Wednesday, Mr. Okafor said'; });
  await page.click('#fixForm button[type=submit]'); await sleep(200);
  const after = await page.evaluate(() => ({ text: document.getElementById('lines').textContent, words: JSON.parse(localStorage.getItem('echolens.settings')).myWords }));
  check('…the line is fixed, and the new name becomes a word to know', /Wednesday, Mr\. Okafor said/.test(after.text) && after.words.includes('Okafor') && !(await page.$eval('#fixDlg', d => d.open)), JSON.stringify(after.words));
  // it learned the fix: the same mistake is written the right way next time
  await page.evaluate(() => { window.__echo.onFinal('the essay is due wensday', 0.9); });
  await sleep(200);
  check('…and it learns from the fix: "wensday" is written "Wednesday" next time', /essay is due Wednesday/.test(await text(page, '#lines')), await text(page, '#lines'));
  const fx = await page.evaluate(() => { document.getElementById('settingsBtn').click(); return { shown: !document.getElementById('fixesBox').hidden, list: document.getElementById('fixesList').textContent }; });
  check('…the fixes it learned are listed in Settings, and can be removed', fx.shown && /wensday.*Wednesday/.test(fx.list), fx.list);
  await page.evaluate(() => { document.querySelector('#fixesList button').click(); document.getElementById('settings').close(); });
  check('…Remove forgets it', await page.evaluate(() => !(JSON.parse(localStorage.getItem('echolens.settings')).myFixes || []).some(f => f.from === 'wensday')));
  await page.click('#historyBtn'); await sleep(300);
  const fixB = await page.evaluateHandle(() => [...document.querySelectorAll('#historyList button')].find(b => b.textContent === 'Fix words'));
  await fixB.click(); await sleep(150);
  await page.$eval('#historyList textarea', t => { t.value = 'Ms. Park: bring your phys ed clothes'; });
  await page.evaluate(() => [...document.querySelectorAll('#historyList button')].find(b => b.textContent === 'Save').click()); await sleep(200);
  await page.type('#histSearch', 'clothes'); await sleep(150);
  check('saved conversations can be searched: the matching words are shown and marked', await page.evaluate(() => document.querySelectorAll('#historyList .hist-item').length === 1 && document.querySelector('#historyList .hist-snippet mark').textContent === 'clothes'), await page.evaluate(() => document.getElementById('histSearch').value + ' | ' + document.getElementById('historyList').innerText.slice(0, 300)));
  await page.$eval('#histSearch', i => { i.value = ''; i.dispatchEvent(new Event('input')); }); await sleep(100);
  check('a saved conversation can be fixed, word by word', await page.evaluate(() => JSON.parse(localStorage.getItem('echolens.history'))[0].text === 'Ms. Park: bring your phys ed clothes'));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  await page.evaluate(() => document.querySelector('#history').close()); await page.click('#settingsBtn'); await sleep(300);
  const ax = await page.evaluate(async () => (await window.axe.run(document.getElementById('settings'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in Settings with Words to know', ax.length === 0, ax.join(' | '));
  // floating captions (Chrome on a computer): a small window on top of other apps
  const hasPip = await page.evaluate(() => 'documentPictureInPicture' in window);
  if (hasPip) {
    await page.evaluate(() => { if (!document.getElementById('settings').open) document.getElementById('settingsBtn').click(); }); await sleep(200);
    await page.$eval('#floatBtn', b => b.scrollIntoView());
    await page.click('#floatBtn'); await sleep(600);
    const pip = await page.evaluate(() => { const w = window.documentPictureInPicture.window; return w ? w.document.getElementById('c').textContent : null; });
    check('floating captions: a window on top shows the latest lines', pip && /essay is due Wednesday/.test(pip), String(pip));
    await page.evaluate(() => window.documentPictureInPicture.window && window.documentPictureInPicture.window.close());
    await page.evaluate(() => document.getElementById('settings').close());
  } else check('floating captions: hidden where the browser can\'t float a window', await page.$eval('#floatBtn', b => b.hidden));
  // sounds it heard: a list of the last day's alerts, kinds and times only
  await page.evaluate(() => { const S = window.__echo; S.raiseAlert('doorbell'); S.raiseAlert('doorbell'); S.raiseAlert('alarm'); document.getElementById('alertClose').click(); });
  await page.click('#historyBtn'); await sleep(300);
  const snd = await page.evaluate(() => ({ list: document.getElementById('soundLog').innerText, stored: localStorage.getItem('echolens.soundLog') }));
  check('sounds it heard: the last day\'s alerts are listed with times, repeats counted', /Alarm/.test(snd.list) && /Someone at the door \(2 times\)/.test(snd.list) && !/samples|audio/.test(snd.stored), snd.list.replace(/\n/g, ' / '));
  await page.click('#soundLogClear'); await sleep(100);
  check('…and the list can be cleared', /No sound alerts/.test(await text(page, '#soundLog')));
  await page.evaluate(() => document.getElementById('history').close());
  // test with my smoke alarm: listens, and says how fast it caught the alarm
  await page.evaluate(() => { document.getElementById('settingsBtn').click(); document.getElementById('alarmTestBtn').click(); });
  await sleep(200);
  await page.click('#atGo');
  const listening = await waitFor(page, () => /Listening… press the alarm/.test(document.getElementById('atStatus').textContent), 15000);
  await sleep(1200);
  await page.evaluate(() => window.__echo.raiseAlert('alarm'));
  await sleep(200);
  const at = await page.evaluate(() => ({ s: document.getElementById('atStatus').textContent, past: document.getElementById('atPast').textContent, kept: JSON.parse(localStorage.getItem('echolens.alarmTests') || '[]') }));
  check('test with my smoke alarm: it listens, then says it caught the alarm and how fast', listening && /Caught it after [0-9.]+ seconds/.test(at.s) && at.kept.length === 1 && at.kept[0].ok && /caught after/.test(at.past), at.s);
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') }).catch(() => {});
  const ax2 = await page.evaluate(async () => (await window.axe.run(document.getElementById('alarmTestDlg'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => v.id));
  check('no WCAG AA problems in the smoke alarm test', ax2.length === 0, ax2.join(' | '));
  await page.evaluate(() => { document.getElementById('alarmTestDlg').close(); const st = document.getElementById('settings'); if (st.open) st.close(); });
  check('no JavaScript errors (words to know, fixing)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
