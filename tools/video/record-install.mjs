// Records the home page, then the Install button and its steps for each kind of device.
// Usage: node tools/video/record-install.mjs <out.mp4> [app-url]
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const out = process.argv[2];
const url = (process.argv[3] || 'https://sightline-qx8x.onrender.com/') + '?home=1&nosw=1';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--hide-scrollbars'] });
const p = await b.newPage();
await p.setViewport({ width: 1500, height: 844 });
await p.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
await p.evaluate(() => document.fonts.ready);
await sleep(1500);
const raw = out.replace(/\.mp4$/, '.webm');
const rec = await p.screencast({ path: raw });
await sleep(2200);
// show the cursor-free click on "Install the app"
await p.click('#welcome .home-ctas [data-install]');
await sleep(2600);
for (const d of ['android', 'computer', 'mac']) { await p.select('#installDevice', d); await sleep(2100); }
await sleep(600);
await rec.stop(); await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', 'fps=30,scale=1500:844,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-an', out]);
rmSync(raw);
console.log('recorded', out);
