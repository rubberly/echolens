// Builds the Presidential SI Challenge kit: PDFs of the report template, slides, project page and judge questions,
// screenshots of the newest screens, the diagram, QR codes and results. Needs the site served at
// http://127.0.0.1:8766/ (python -m http.server 8766 --bind 127.0.0.1).
//   node tools/make-kit.mjs <output folder>
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
if (!OUT) { console.error('usage: node tools/make-kit.mjs <output folder>'); process.exit(1); }
const BASE = 'http://127.0.0.1:8766/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const d of ['', 'screenshots', 'diagram-and-qr', 'results']) fs.mkdirSync(path.join(OUT, d), { recursive: true });

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 0 });

async function pdf(url, file, opts = {}, prep) {
  const p = await browser.newPage();
  await p.setViewport({ width: opts.width || 1200, height: opts.height || 900 });
  await p.goto(BASE + url, { waitUntil: 'networkidle0', timeout: 120000 });
  await sleep(1500);
  if (prep) await prep(p);
  await p.emulateMediaType('print');
  await p.pdf({ path: path.join(OUT, file), printBackground: true, preferCSSPageSize: true, ...(opts.pdf || {}) });
  await p.close();
  console.log('made', file);
}
await pdf('report.html', '01-Report-template.pdf');
await pdf('slides.html', '02-Slides.pdf', { width: 1600, height: 900 });
await pdf('pitch.html', '03-Project-page.pdf', { pdf: { format: 'Letter', margin: { top: '0.5in', bottom: '0.5in', left: '0.4in', right: '0.4in' } } },
  async p => { await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } window.scrollTo(0, 0); }); await sleep(1500); });
await pdf('docs/tester-consent.html', '08-Tester-permission-form.pdf', { pdf: { format: 'Letter' } });
await pdf('qa.html', '04-Judge-questions.pdf', { pdf: { format: 'Letter', margin: { top: '0.5in', bottom: '0.5in', left: '0.5in', right: '0.5in' } } },
  async p => { await p.evaluate(() => { const d = document.querySelector('details'); if (d) d.open = true; }); });

// ---- screenshots of the newest screens, on a phone-sized screen ----
async function phone(settings) {
  const p = await browser.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(BASE + '?nosw=1', { waitUntil: 'domcontentloaded' });
  await p.evaluate(s => { localStorage.clear(); localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, ...s })); }, settings || {});
  await p.reload({ waitUntil: 'networkidle0' });
  await sleep(800);
  return p;
}
const shot = (p, name) => p.screenshot({ path: path.join(OUT, 'screenshots', name + '.png') });

let p = await phone({ plainEnglish: true, names: ['Sam'] });
for (const [t, c] of [["Okay everyone, the science fair is next Friday at six.", 0.92], ["Sam, it's a piece of cake, but let's take a rain check on the poster.", 0.9], ["The appointment is postponed until Monday.", 0.88]]) { await p.evaluate((t, c) => window.__echo.onFinal(t, c), t, c); await sleep(300); }
await sleep(2000);
await p.evaluate(() => { const b = document.getElementById('alertClose'); if (!document.getElementById('alert').hidden) b.click(); });
await sleep(800);
await shot(p, 'new-01-idioms-explained');
await p.evaluate(() => window.__echo.raiseAlert('alarm')); await sleep(2200);
await shot(p, 'new-02-urgent-alert-text-911');
await p.close();

p = await phone();
await p.click('#settingsBtn'); await sleep(500);
await p.evaluate(() => { const h = [...document.querySelectorAll('#settings h3')].find(x => x.textContent === 'Sign language'); h.scrollIntoView(); });
await sleep(400); await shot(p, 'new-03-settings-sign-language');
await p.evaluate(() => document.getElementById('smokeWarn').scrollIntoView({ block: 'center' }));
await sleep(400); await shot(p, 'new-04-settings-not-a-smoke-alarm');
await p.click('#homeTrainBtn'); await sleep(600);
await shot(p, 'new-05-train-my-home');
await p.close();

p = await phone({ asrSize: 'tiny' });
await p.click('#settingsBtn'); await sleep(400);
await p.click('#mediaBtn'); await sleep(500);
// a real run: one of the accuracy lab's recordings, captioned by Whisper on this computer
await (await p.$('#mediaFile')).uploadFile('media/eval/mark-4.wav');
await p.waitForFunction(() => /Done|ouldn/.test(document.getElementById('mediaStatus').textContent), { timeout: 600000 });
await shot(p, 'new-06-captions-for-a-recording');
await p.close();

p = await phone();
await p.evaluate(() => window.__echo.startNight()); await sleep(1200);
await shot(p, 'new-07-night-guard-honest');
await p.close();

await browser.close();
console.log('done');
