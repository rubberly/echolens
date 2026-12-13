// End-to-end check of the two judge-facing pages in real Chrome: the mall simulation (sim.html)
// and the field test (test.html). Usage: node tests/e2e-demo.mjs   (screenshots go to test-output/)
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
const noise = e => /favicon|net::ERR|TensorFlow Lite|XNNPACK|GPU stall|WebGL/i.test(e);
async function waitFor(page, fn, ms = 15000, arg) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await sleep(100); }
  return false;
}
const lens = page => text(page, '#lens');

// ---------- 1. Mall simulation with the glasses on ----------
{
  const page = await newPage(1280, 800, false);
  await page.goto(BASE + 'sim.html?fast', { waitUntil: 'networkidle0' });
  check('mall simulation opens with a 3D mall and an intro', await page.evaluate(() => !!window.__sim) && await visible(page, '#intro'));
  const body = await page.evaluate(() => document.body.innerText);
  check('there is nothing to buy: no prices or shop links', !/\$\d|Find one online|Add to cart/i.test(body) && /can't buy anything/i.test(body));
  await shot(page, '30-sim-intro');
  await page.click('#startOn');
  check('starting with EchoLens on shows the lens', await waitFor(page, () => !document.getElementById('lens').hidden, 3000));
  // Maya calls from behind you
  const behind = await waitFor(page, () => /behind you/.test(document.getElementById('lens').textContent), 12000);
  check('a voice behind you is captioned', behind, await lens(page));
  check('…with an arrow that says it is behind you', /^behind/.test(await page.$eval('#lens .dir', el => el.getAttribute('aria-label')).catch(() => '')));
  check('…and an unknown person is "Voice A" until they say their name', /Voice A:/.test(await lens(page)));
  await shot(page, '31-sim-behind');
  await page.evaluate(() => { const s = window.__sim; s.turnToward(s.P.maya); });
  check('when Maya asks a question, you get answers to pick', await waitFor(page, () => !document.getElementById('replies').hidden, 25000));
  check('…and now her captions use her name', await waitFor(page, () => /Maya:\s*It's me, Maya/.test(document.getElementById('lens').textContent), 2000), await lens(page));
  await page.click('#replies .reply');
  check('your answer appears in the captions as "You"', await waitFor(page, () => /You:\s*Sure/.test(document.getElementById('lens').textContent), 3000));
  // her mouth moves with the words: closed for m, wide open for a
  const shapes = await page.evaluate(() => new Promise(resolve => {
    const s = window.__sim, m = s.P.maya, hs = [];
    s.say(m, 'Mama made a big apple pie for my mom');
    const t0 = performance.now();
    (function tick() { hs.push(m.inner.scale.y); if (performance.now() - t0 < 700) requestAnimationFrame(tick); else resolve(hs); })();
  }));
  check("Maya's mouth closes and opens as she talks", Math.min(...shapes) < 0.003 && Math.max(...shapes) > 0.015, `min ${Math.min(...shapes).toFixed(4)} max ${Math.max(...shapes).toFixed(4)} frames ${shapes.length}`);
  check('Maya walks off after your answer', await waitFor(page, () => window.__sim.done.maya === true, 15000));
  // Priya at the Sneaker Shop: you can't buy anything
  await page.evaluate(() => window.__sim.goTo(window.__sim.P.priya));
  check('the Sneaker Shop assistant talks to you when you walk up', await waitFor(page, () => !document.getElementById('replies').hidden, 15000), await lens(page));
  await page.evaluate(() => { document.querySelectorAll('#replies .reply')[1].click(); });
  check('asking to buy gets "no sales": shopping is off', await waitFor(page, () => /no sales/.test(document.getElementById('lens').textContent), 10000), await lens(page));
  await page.evaluate(() => { window.__sim.setGlasses(true); window.__sim.sim.zoom = true; document.getElementById('zoomBtn').setAttribute('aria-pressed', 'true'); });
  await sleep(500);
  await shot(page, '32-sim-priya-zoom');
  await page.evaluate(() => { window.__sim.sim.zoom = false; });
  check('Priya finishes', await waitFor(page, () => window.__sim.done.priya === true, 15000));
  // Mr. Ortiz at the Book Nook
  await page.evaluate(() => window.__sim.goTo(window.__sim.P.ortiz));
  check('the Book Nook assistant talks to you', await waitFor(page, () => !document.getElementById('replies').hidden, 15000));
  await page.click('#replies .reply');
  check('…and answers your question', await waitFor(page, () => /two o'clock/.test(document.getElementById('lens').textContent), 10000), await lens(page));
  // the loudspeaker announcement (it starts once you've met one of the shop assistants)
  check('a loudspeaker announcement is captioned', await waitFor(page, () => /Loudspeaker:/.test(document.getElementById('lens').textContent), 20000), await lens(page));
  // Jordan and Sam at the fountain
  await page.evaluate(() => window.__sim.goTo(window.__sim.P.jordan));
  check('two people chatting are labelled as two different voices', await waitFor(page, () => { const t = document.getElementById('lens').textContent; return /Voice [B-D]:.*Voice [B-D]:/s.test(t) || (/Voice [B-D]:/.test(t) && /Jordan|Sam/.test(t)); }, 15000), await lens(page));
  await shot(page, '33-sim-fountain');
  // glass breaking, then the fire alarm
  check('glass breaking shows an alert', await waitFor(page, () => window.__sim.sim.log.some(e => e.kind === 'alert' && e.text === 'Glass breaking'), 20000));
  check('…and a [glass breaking] tag in the captions', await page.evaluate(() => window.__sim.sim.log.some(e => e.kind === 'sound' && e.text === 'glass breaking' && e.glasses) && window.__sim.sim.stats.onSounds >= 1));
  check('the fire alarm goes off and shows the way out', await waitFor(page, () => /Fire alarm/.test(document.getElementById('alert').textContent) && !document.getElementById('alert').hidden, 30000), await text(page, '#alert'));
  check('…with an arrow to the exit behind you', /Leave by the exit · behind/.test(await text(page, '#alert')), await text(page, '#alert'));
  await shot(page, '34-sim-fire-alarm');
  await page.evaluate(() => { const p = window.__sim.player; p.x = 0; p.z = 27.4; });
  check('walking out of the exit ends the visit with a summary', await waitFor(page, () => !document.getElementById('summary').hidden, 3000));
  const sum = await text(page, '#sumScore');
  check('the summary counts captioned lines and sounds with direction', /lines captioned/.test(sum) && /Sounds shown with their direction\s*2/.test(sum), sum);
  await shot(page, '35-sim-summary');
  check('no JavaScript errors (mall, glasses on)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 2. Mall simulation without the glasses, on a phone ----------
{
  const page = await newPage(390, 844, true);
  await page.goto(BASE + 'sim.html?fast&start=off', { waitUntil: 'networkidle0' });
  check('a link can start the walk straight away, glasses off', !(await visible(page, '#intro')) && await page.evaluate(() => window.__sim.sim.started && !window.__sim.sim.glasses));
  check('without glasses there are no captions', await waitFor(page, () => !!window.__sim.P.maya.line, 8000) && !(await visible(page, '#lens')));
  check("someone talking behind you: the visit tells you you'd never know", await waitFor(page, () => window.__sim.sim.log.some(e => e.kind === 'toast' && /never know/.test(e.text)), 12000));
  await page.evaluate(() => { const s = window.__sim; s.turnToward(s.P.maya); });
  check('when you can see their face, you are asked what they said', await waitFor(page, () => !document.getElementById('quiz').hidden, 25000));
  await shot(page, '36-sim-lipread');
  await page.evaluate(() => { const r = window.__sim.sim.quizRight; [...document.querySelectorAll('#quiz .opt')].find(b => b.textContent.includes(r)).click(); });
  check('a right lip-reading guess is counted', await waitFor(page, () => window.__sim.sim.stats.offRight === 1, 3000));
  await page.evaluate(() => window.__sim.finish());
  const sum = await text(page, '#sumScore');
  check('the summary compares lip-reading with what was said', /Lip-reading guesses right\s*1 of 1/.test(sum) && /lines said near you/.test(sum), sum);
  check('…and suggests walking it again with EchoLens on', /with EchoLens on/i.test(await text(page, '#summary')));
  await shot(page, '37-sim-summary-phone');
  check('no JavaScript errors (mall, phone, glasses off)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}

// ---------- 3. Field test: caption accuracy, sound alerts, tester feedback, results ----------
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

// ---------- 4. Tour mode and split screen (for the video and the stage) ----------
{
  const page = await newPage(1280, 720, false);
  await page.goto(BASE + 'sim.html?tour&fast', { waitUntil: 'networkidle0' });
  check('tour mode starts by itself, controls hidden', await page.evaluate(() => window.__sim.sim.started) && !(await visible(page, '#top')) && !(await visible(page, '#intro')));
  check('tour shows a callout to explain what you see', await waitFor(page, () => !document.getElementById('callout').hidden, 4000), await text(page, '#callout'));
  check('tour walks the whole visit to the summary by itself', await waitFor(page, () => window.__sim.sim.done, 90000), await page.evaluate(() => JSON.stringify(window.__sim.done)));
  const calls = await page.evaluate(() => window.__sim.sim.log.filter(e => e.kind === 'callout').map(e => e.text));
  check('…naming each feature as it happens', calls.length >= 6 && calls.some(c => /behind/.test(c)) && calls.some(c => /exit/.test(c)), calls.join(' | '));
  const st = await page.evaluate(() => window.__sim.sim.stats);
  check('…first without glasses (lip-reading), then with them', st.offAsked >= 1 && st.onLines >= 8 && st.onSounds === 2, JSON.stringify(st));
  check('no JavaScript errors (tour)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}
{
  const page = await newPage(1280, 720, false);
  await page.goto(BASE + 'sim.html?split&fast', { waitUntil: 'networkidle0' });
  check('split screen labels both halves', /Without EchoLens/.test(await text(page, '#splitLabels')) && /With EchoLens/.test(await text(page, '#splitLabels')));
  await waitFor(page, () => /Voice A/.test(document.getElementById('lens').textContent), 10000);
  const box = await page.$eval('#lens', el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; });
  check('captions sit in the right ("with EchoLens") half', box.left >= 640 && box.right <= 1280, JSON.stringify(box));
  check('a glowing ring marks who is talking', await waitFor(page, () => Object.values(window.__sim.P).some(p => p.ring.visible), 8000));
  await shot(page, '40-sim-split');
  check('split screen also walks to the end', await waitFor(page, () => window.__sim.sim.done, 90000));
  check('no JavaScript errors (split)', page.errors.filter(e => !noise(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}
{
  // the captions move up when the person talking has their mouth behind them
  const page = await newPage(1280, 720, false);
  await page.goto(BASE + 'sim.html?start=on', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { const s = window.__sim; s.goTo(s.P.jordan); s.say(s.P.jordan, 'This is a long test line, so the mouth keeps moving for a good while longer than usual.'); s.player.pitch = 0.6; });
  await waitFor(page, () => !!window.__sim.P.jordan.line, 8000);
  check('captions never cover the mouth of the person talking', await waitFor(page, () => document.getElementById('lens').classList.contains('high'), 3000));
  check('the glasses frame shows when the glasses are on', await visible(page, '#lensFrame'));
  await page.ctx.close();
}

// ---------- 5. Pitch page, slides, report, judge practice ----------
const sample = [
  { kind: 'caption', cond: 'quiet', score: 0.95, tester: 'T1', at: 1 }, { kind: 'caption', cond: 'noise', score: 0.7, tester: 'T2', at: 2 },
  { kind: 'sound', target: 'doorbell', alerts: ['doorbell'], latencyMs: 1500, tester: 'T1', at: 3 }, { kind: 'sound', target: 'alarm', alerts: [], latencyMs: null, tester: 'T2', at: 4 },
  { kind: 'feedback', rating: 5, comment: 'The arrows are great', tester: 'T1', at: 5 },
];
{
  const page = await newPage(1280, 900, false);
  await page.goto(BASE + 'pitch.html', { waitUntil: 'networkidle0' });
  check('pitch page: headline, demo, diagram and model card', /See every voice/.test(await text(page, 'h1')) && (await page.$$('.model-card tbody tr')).length === 6 && await page.$eval('.diagram', i => i.complete && i.naturalWidth > 0));
  check('pitch page: before field tests, a clear "under way" note (no made-up numbers)', /under way/.test(await text(page, '#results')));
  await page.evaluate(t => localStorage.setItem('echolens.fieldtest', JSON.stringify(t)), sample);
  await page.reload({ waitUntil: 'networkidle0' });
  const res = await text(page, '#results');
  check('pitch page: field-test results become tiles and bar charts', /83%/.test(res) && /50%/.test(res) && (await page.$$('.bar-row')).length === 4 && /The arrows are great/.test(res), res.slice(0, 200));
  check('pitch page: QR codes for the mall, app and page', (await page.$$('.qrs img')).length === 3);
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
  check('slides: a 10-slide deck', n === 10, String(n));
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
  check('report: 7 letter pages with a space to write for each scored part', (await page.$$('.page')).length === 7 && (await page.$$('.write')).length >= 8);
  await page.emulateMediaType('print');
  const small = await page.evaluate(() => [...document.querySelectorAll('.page p, .page li, .page td, .page th')].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length);
  check('report: no text under 12 point when printed', small === 0, `${small} small`);
  // each section is one printed page: it must fit inside a letter page's printable area (8.5 x 11 in, 0.7 in margins)
  await page.setViewport({ width: Math.round(7.1 * 96), height: 900 });
  const tall = await page.evaluate(() => [...document.querySelectorAll('.page')].map(el => Math.round(el.getBoundingClientRect().height)));
  check('report: every section fits on one printed page, so the PDF is 7 pages (10 at most)', tall.length <= 10 && tall.every(h => h <= 9.6 * 96), tall.join(', '));
  check('no JavaScript errors (report)', page.errors.filter(e => !noise(e) && !/404/.test(e)).length === 0, page.errors.join(' | '));
  await page.ctx.close();
}
{
  const page = await newPage(390, 844, true);
  await page.goto(BASE + 'qa.html', { waitUntil: 'networkidle0' });
  check('judge practice: 25 questions', await page.evaluate(() => window.__qa.count) === 25 && (await page.$$('#qaList li')).length === 25);
  await page.click('#qaShow');
  check('…the answer shows when asked, with where to look', await visible(page, '#qaA') && /Where to look/.test(await text(page, '#qaA')));
  await page.click('#qaKnew');
  check('…and "I knew it" counts and moves on', /Question 2 of 25/.test(await text(page, '#qaNum')) && /1 of 25/.test(await text(page, '#qaScore')));
  await page.addScriptTag({ path: path.join(ROOT, 'node_modules/axe-core/axe.min.js') });
  const ax = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
  check('no WCAG AA problems in judge practice', ax.length === 0, ax.join(' | '));
  await page.ctx.close();
}

// ---------- 6. Field test results go to the site with the lab password ----------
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

// ---------- 7. The mall works offline after the app has been opened once ----------
if (!process.env.BASE_URL) {
  const page = await newPage(1280, 720, false);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'networkidle0' }); await sleep(800);
  await page.setOfflineMode(true);
  let ok = false;
  try { await page.goto(BASE + 'sim.html?start=on', { waitUntil: 'domcontentloaded' }); ok = await waitFor(page, () => !!window.__sim && window.__sim.sim.started, 8000); } catch { ok = false; }
  check('the mall simulation opens with no internet (for the stage)', ok);
  try { await page.goto(BASE + 'slides.html', { waitUntil: 'domcontentloaded' }); ok = await waitFor(page, () => !!window.__deck, 8000); } catch { ok = false; }
  check('the slides open with no internet too', ok);
  await page.ctx.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
