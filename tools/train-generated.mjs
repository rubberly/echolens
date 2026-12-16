// Trains Sightline's sound types without recording anyone: made-up sounds (tools/gen-sounds.mjs) and generated
// voices (media/eval) go through the app's own AI sound model in headless Chrome, and the result is tested on
// sounds it never trained on. Writes .scratch/gen-model.json and .scratch/gen-report.json.
// Needs the site served at http://127.0.0.1:8766/ (python -m http.server 8766 --bind 127.0.0.1).
//   node tools/train-generated.mjs [nTrain] [nTest]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [nTrain = 40, nTest = 15] = process.argv.slice(2).map(Number);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 0 });
const page = await browser.newPage();
page.on('console', m => { if (m.text().startsWith('[gen]')) console.log(m.text()); });
page.on('pageerror', e => console.log('page error', e.message));
await page.goto('http://127.0.0.1:8766/tools/blank.html', { waitUntil: 'load' }).catch(() => {});
await page.addScriptTag({ type: 'module', url: 'http://127.0.0.1:8766/tools/train-generated-page.mjs' });
await page.waitForFunction(() => !!window.trainGenerated, { timeout: 60000 });
const out = await page.evaluate((a, b) => window.trainGenerated({ nTrain: a, nTest: b }), nTrain, nTest);
fs.mkdirSync('.scratch', { recursive: true });
fs.writeFileSync('.scratch/gen-model.json', JSON.stringify(out.model));
fs.writeFileSync('.scratch/gen-report.json', JSON.stringify(out.report, null, 1));
console.log(JSON.stringify(out.report, null, 1));
await browser.close();
