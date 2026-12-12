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

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
