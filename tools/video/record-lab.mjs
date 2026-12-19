// Records the accuracy lab full screen (wide layout, larger type), scrolling slowly through the results.
// Usage: node tools/video/record-lab.mjs <out.mp4> [seconds] [app-url]
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const out = process.argv[2], secs = Number(process.argv[3] || 14);
const url = (process.argv[4] || 'https://sightline-qx8x.onrender.com/') + 'accuracy.html';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--hide-scrollbars'] });
const p = await b.newPage();
await p.setViewport({ width: 1500, height: 844 });
await p.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
await p.addStyleTag({ content: `
  body { zoom: 1.3; }
  .lab-head, .lab-main { width: min(1060px, 100%) !important; }
  .acc-tiles { grid-template-columns: repeat(4, 1fr) !important; }
  .acc-tiles > :nth-child(n+5) { display: none !important; } /* the saved sound-test row predates the beep check */
` });
await p.evaluate(() => document.fonts.ready);
await new Promise(r => setTimeout(r, 1500));
const raw = out.replace(/\.mp4$/, '.webm');
const rec = await p.screencast({ path: raw });
await new Promise(r => setTimeout(r, 1500));
// scroll gently down to the "Last full run" results and a little past
const target = await p.evaluate(() => { const e = document.getElementById('accSaved'); return e && !e.hidden ? e.getBoundingClientRect().top + scrollY - 40 : 500; });
const steps = Math.round((secs - 3) * 30);
for (let i = 1; i <= steps; i++) {
  const k = i / steps, e = k * k * (3 - 2 * k);
  await p.evaluate(y => window.scrollTo(0, y), Math.round(target * 1.25 * e));
  await new Promise(r => setTimeout(r, 1000 / 30));
}
await new Promise(r => setTimeout(r, 1500));
await rec.stop(); await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', 'fps=30,scale=1500:844,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-an', out]);
rmSync(raw);
console.log('recorded', out);
