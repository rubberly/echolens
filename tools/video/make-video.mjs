// Builds a draft of the Challenge video: designed scenes (titles, numbers, how it works, safety,
// what's different, next steps, end card) cut together with screen recordings of the app.
// It has no voice: the team records their own narration over it (see VIDEO-SCRIPT.md).
// Usage: node tools/video/make-video.mjs <out-folder> <clips-folder> [base-url]
//   base-url: where the app and tools/video/scenes.html are served (default http://127.0.0.1:8766/)
// Needs Chrome and ffmpeg. Output: <out>/Sightline-video-draft.mp4 (1920x1080, 30 fps, under 4 minutes).
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const OUT = resolve(process.argv[2] || 'video-out');
const CLIPS = resolve(process.argv[3] || 'video-clips');
const BASE = process.argv[4] || 'http://127.0.0.1:8766/';
const SEG = join(OUT, 'segments');
mkdirSync(SEG, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'],
});
const VF = 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x141311,fps=30,format=yuv420p';
const PHONE_VF = 'scale=-2:1000,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x141311,fps=30,format=yuv420p';

async function record(name, { url, seconds, phone = false, setup, run }) {
  const out = join(SEG, name + '.mp4');
  if (existsSync(out) && !process.env.REDO) return out;
  const page = await browser.newPage();
  await page.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 1.28, isMobile: true, hasTouch: true } : { width: 1920, height: 1080 });
  if (setup) await page.evaluateOnNewDocument(setup);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await sleep(phone ? 1200 : 150);
  const raw = join(SEG, name + '.raw.webm');
  const rec = await page.screencast(phone ? { path: raw, crop: { x: 0, y: 0, width: 390, height: 844 } } : { path: raw });
  const t0 = Date.now();
  try { if (run) await run(page); const left = seconds * 1000 - (Date.now() - t0); if (left > 0) await sleep(left); }
  finally { await rec.stop(); }
  await page.close();
  await sleep(400);
  ff(['-i', raw, '-t', String(seconds), '-vf', phone ? PHONE_VF : VF, '-c:v', 'libx264', '-crf', '18', '-an', out]);
  rmSync(raw);
  console.log('recorded', name);
  return out;
}

async function lowerThird(name, k, v) {
  const png = join(SEG, 'lt-' + name + '.png');
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  await page.goto(`${BASE}tools/video/scenes.html?s=lt&k=${encodeURIComponent(k)}&v=${encodeURIComponent(v)}`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: png, omitBackground: true });
  await page.close();
  return png;
}

// an existing clip, trimmed, with a lower third that fades in and out
function clipSeg(name, file, start, seconds, lt) {
  const out = join(SEG, name + '.mp4');
  if (existsSync(out) && !process.env.REDO) return out;
  const fade = `fade=t=in:st=0.8:d=0.4:alpha=1,fade=t=out:st=${seconds - 1.4}:d=0.4:alpha=1`;
  ff(['-ss', String(start), '-t', String(seconds), '-i', file, '-loop', '1', '-t', String(seconds), '-i', lt,
    '-filter_complex', `[0:v]${VF}[b];[1:v]format=rgba,${fade}[o];[b][o]overlay=0:0:shortest=1,format=yuv420p`,
    '-r', '30', '-c:v', 'libx264', '-crf', '18', '-an', out]);
  console.log('cut', name);
  return out;
}

const S = (s) => `${BASE}tools/video/scenes.html?s=${s}`;
// the app itself comes from the live site (APP_URL), the designed scenes from BASE
const APP_URL = process.env.APP_URL || BASE;
const APP = `${APP_URL}?nosw=1`;
const settings = (extra) => `localStorage.setItem('echolens.settings', JSON.stringify(Object.assign({ onboarded: true, saveHistory: true }, ${JSON.stringify(extra)})));`;

// ---------- the new feature clips (phone) ----------
const wordsClip = await record('raw-words', {
  url: APP, phone: true, seconds: 26,
  setup: new Function(settings({ myWords: ['Ms. Okafor', 'photosynthesis'] })),
  run: async (p) => {
    const say = (t) => p.evaluate((t) => window.__echo.onFinal(t, 0.9), t);
    await sleep(800); await say('Okay everyone, settle down please.');
    await sleep(1800); await say('Today Ms Okafor wants us to finish the photo synthesis lab.');
    await sleep(2200); await say('The report is due on wensday.');
    await sleep(2200);
    await p.evaluate(() => [...document.querySelectorAll('#lines .line')].pop().querySelector('.txt').click());
    await sleep(1600);
    await p.$eval('#fixIn', (i) => { i.focus(); i.select(); });
    await p.keyboard.type('The report is due on Wednesday.', { delay: 55 });
    await sleep(900);
    await p.click('#fixForm button[type=submit]');
    await sleep(2200); await say('Remember, wensday after lunch.');
    await sleep(3000);
  },
});
const alertsClip = await record('raw-alerts', {
  url: APP, phone: true, seconds: 27,
  setup: new Function(settings({})),
  run: async (p) => {
    await sleep(800);
    await p.evaluate(() => window.__echo.onFinal('Can you grab the mail when you go out?', 0.9));
    await sleep(1500);
    await p.evaluate(() => window.__echo.raiseAlert('doorbell'));
    await sleep(3500);
    await p.evaluate(() => document.getElementById('alertClose').click());
    await sleep(800);
    await p.evaluate(() => { document.getElementById('settingsBtn').click(); });
    await sleep(700);
    await p.evaluate(() => document.getElementById('alarmTestBtn').click());
    await sleep(1800);
    await p.click('#atGo');
    await sleep(3200);
    await p.evaluate(() => window.__echo.raiseAlert('alarm'));
    await sleep(3200);
    await p.evaluate(() => { document.getElementById('alertClose').click(); document.getElementById('alarmTestDlg').close(); document.getElementById('settings').close(); });
    await sleep(500);
    await p.evaluate(() => document.getElementById('historyBtn').click());
    await sleep(4000);
  },
});

// ---------- designed scenes ----------
const segs = [];
segs.push(await record('s01-title', { url: S('title'), seconds: 7 }));
segs.push(await record('s02-problem', { url: S('problem'), seconds: 20 }));
const demoClip = await record('raw-demo', { url: `${APP_URL}?demo=1&nosw=1`, phone: true, seconds: 27, setup: new Function(settings({})) });
segs.push(clipSeg('s03-demo', demoClip, 1, 26, await lowerThird('demo', 'Meet Sightline', 'Live captions · who is talking · sound alerts')));
segs.push(await record('s04-how', { url: S('how'), seconds: 18 }));
segs.push(clipSeg('s05-words', wordsClip, 0, 26, await lowerThird('words', 'New', 'Words to know · tap a line to fix it · it learns')));
segs.push(clipSeg('s06-alerts', alertsClip, 0, 27, await lowerThird('alerts', 'Sound alerts', 'Doorbell · test with my smoke alarm · sounds it heard')));
segs.push(clipSeg('s07-anyphone', join(CLIPS, '03-home-3d-phone.mp4'), 1, 14, await lowerThird('any', 'No app store', 'Works in the browser on any phone or computer')));
segs.push(await record('s08-accuracy', { url: S('accuracy'), seconds: 16 }));
segs.push(clipSeg('s09-lab', join(CLIPS, '06-accuracy-lab.mp4'), 2, 12, await lowerThird('lab', 'Accuracy lab', 'Every change is tested on recordings with known answers')));
segs.push(await record('s10-safety', { url: S('safety'), seconds: 15 }));
segs.push(await record('s11-different', { url: S('different'), seconds: 16 }));
segs.push(await record('s12-next', { url: S('next'), seconds: 12 }));
segs.push(await record('s13-end', { url: S('end'), seconds: 10 }));
await browser.close();

// ---------- join: each scene fades in and out through black, then a silent sound track ----------
const durs = segs.map(f => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim()));
const FD = 0.3, faded = [];
segs.forEach((f, i) => {
  const o = join(SEG, 'f-' + f.split(/[\\/]/).pop());
  ff(['-i', f, '-vf', `fps=30,format=yuv420p,fade=t=in:st=0:d=${FD},fade=t=out:st=${(durs[i] - FD).toFixed(3)}:d=${FD}`, '-video_track_timescale', '15360', '-c:v', 'libx264', '-crf', '18', '-an', o]);
  faded.push(o);
});
const list = join(SEG, 'list.txt');
writeFileSync(list, faded.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
const joined = join(SEG, 'joined.mp4');
ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined]);
const t = durs.reduce((a, b) => a + b, 0), X = 0;
const final = join(OUT, 'Sightline-video-draft.mp4');
ff(['-i', joined, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', final]);
// a timing sheet so the narration can be lined up
let at = 0; const rows = segs.map((f, i) => { const r = `${String(Math.floor(at / 60))}:${String(Math.floor(at % 60)).padStart(2, '0')}  ${f.split(/[\\/]/).pop()}`; at += durs[i] - (i < segs.length - 1 ? X : 0); return r; });
writeFileSync(join(OUT, 'timing.txt'), rows.join('\n') + `\nTotal ${t.toFixed(1)} s\n`);
console.log('made', final, t.toFixed(1), 's');
