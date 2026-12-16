// Records screen clips of the live site for the 4-minute Challenge video.
// Usage: node tools/record-broll.mjs <out-folder> [base-url]
// Each clip is a horizontal 1920x1080 MP4 with no sound. Needs Chrome and ffmpeg.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || 'broll';
const BASE = process.argv[3] || 'https://rubberly.github.io/echolens/';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--hide-scrollbars'],
});

async function clip(name, { url, w = 1920, h = 1080, phone = false, run }) {
  const page = await browser.newPage();
  // phones: record a phone-sized page, then centre it on a 1920x1080 frame
  await page.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 1.28, isMobile: true, hasTouch: true } : { width: w, height: h });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('echolens.settings', JSON.stringify({ onboarded: true, name: 'Sam' })); } catch {} });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await sleep(1200);
  const raw = join(OUT, name + '.raw.webm');
  const rec = await page.screencast({ path: raw });
  try { await run(page); } finally { await rec.stop(); }
  await page.close();
  await sleep(500);
  const vf = phone
    ? 'scale=-2:1000,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x141311,fps=30'
    : 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x141311,fps=30';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-an', join(OUT, name + '.mp4')]);
  rmSync(raw);
  console.log('made', name);
}

async function scrollSlowly(page, sel, seconds) {
  await page.evaluate(async (sel, seconds) => {
    const el = sel ? document.querySelector(sel) : document.scrollingElement;
    const end = el.scrollHeight - el.clientHeight, t0 = performance.now();
    await new Promise(done => {
      const step = (t) => { const p = Math.min(1, (t - t0) / (seconds * 1000)); el.scrollTop = end * (p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2); p < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    });
  }, sel, seconds);
}

const only = process.argv[4];
const clips = [
  ['01-demo-computer', { url: BASE + '?demo=1&nosw=1', run: async () => sleep(26000) }],
  ['02-demo-phone', { url: BASE + '?demo=1&nosw=1', phone: true, run: async () => sleep(26000) }],
  ['03-home-3d-phone', { url: BASE + '?home=1&nosw=1', run: async (p) => {
    await sleep(3000);
    const tries = await p.$$('#phone3d .p3-try');
    for (const i of [0, 1, 2]) { if (tries[i]) { await tries[i].click(); await sleep(4000); } }
  } }],
  ['04-home-scroll', { url: BASE + '?home=1&nosw=1', run: async (p) => { await sleep(1500); await scrollSlowly(p, '#welcome .steps', 30); await sleep(1500); } }],
  ['05-project-page-scroll', { url: BASE + 'pitch.html', run: async (p) => { await sleep(1500); await scrollSlowly(p, null, 40); await sleep(1500); } }],
  ['06-accuracy-lab', { url: BASE + 'accuracy.html', run: async (p) => { await sleep(1500); await scrollSlowly(p, null, 20); await sleep(1500); } }],
  ['07-speech-practice', { url: BASE + 'speak.html', run: async (p) => { await sleep(1500); await scrollSlowly(p, null, 12); await sleep(1500); } }],
  ['08-field-test-page', { url: BASE + 'test.html', run: async (p) => { await sleep(1500); await scrollSlowly(p, null, 15); await sleep(1500); } }],
];
for (const [name, opts] of clips) {
  if (only && !name.startsWith(only)) continue;
  try { await clip(name, opts); } catch (e) { console.log('FAILED', name, e.message); }
}
await browser.close();
