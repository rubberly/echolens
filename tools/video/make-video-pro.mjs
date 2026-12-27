// Builds the narrated Sightline video: designed scenes, the app in a phone frame with callouts,
// captions burned in (in Sightline's own caption style), stand-in narration and an original music bed.
// Also writes an .srt caption file.
//
// Usage: node tools/video/make-video-pro.mjs <work-folder> <phone-clips-folder> <desktop-clips-folder>
//   env BASE: where tools/video/scenes.html is served (default http://127.0.0.1:8766/)
// Needs: vo/<id>.wav (run vo/tts.ps1, or put your own recordings there with the same names),
//        <work>/music.wav (python tools/video/music.py <work>/music.wav), Chrome, ffmpeg.
// Swap in your own voices: record each line of narration.json as vo/<id>.wav, then run this again.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORK = resolve(process.argv[2] || 'video-pro');
const PHONE = resolve(process.argv[3] || join(WORK, 'segments'));
const DESK = resolve(process.argv[4] || 'video-clips');
const BASE = process.env.BASE || 'http://127.0.0.1:8766/';
const SEG = join(WORK, 'pro'); mkdirSync(SEG, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const dur = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
const NARR = JSON.parse(readFileSync(join(HERE, 'narration.json'), 'utf8'));
const LEAD = 0.7, TAIL = 1.0;

const SCENES = [
  { id: 's01', kind: 'scene', scene: 'title', where: 'Sightline' },
  { id: 's00', kind: 'scene', scene: 'team', where: 'Meet the maker', team: true },
  { id: 's02', kind: 'scene', scene: 'problem', where: 'The problem' },
  { id: 's03', kind: 'phone', clip: 'raw-demo.mp4', shakeAt: 13.25, where: 'Live demo', k: 'Live demo', h: 'Captions for the room you\'re in.',
    items: [['Who is talking', 'Voice A, Voice B, or a name'], ['Said loudly or quietly', 'Marked on each line'], ['Your name', 'Three taps, and the line lights up'], ['Sounds in the captions', '[door], [laughter], alarms with Text 911']] },
  { id: 's04', kind: 'scene', scene: 'how', where: 'How it works' },
  { id: 's05', kind: 'phone', clip: 'raw-words.mp4', where: 'Words to know', k: 'New', h: 'It learns your words.',
    items: [['Words to know', 'Names and class words, spelled your way'], ['Tap a line to fix it', 'The fix is saved with the conversation'], ['It learns the fix', '"wensday" is written "Wednesday" next time']] },
  { id: 's06', kind: 'phone', clip: 'raw-alerts.mp4', where: 'Sound alerts', k: 'Sound alerts', h: 'Never miss the sounds that matter.',
    items: [['Doorbell, sirens, a baby, alarms', 'Buzz, flash and your watch'], ['Hard of hearing?', 'A loud, low alarm and a soft chime'], ['Test with my smoke alarm', 'Caught or not, and how many seconds'], ['Sounds it heard', 'The last 24 hours, kinds and times only']] },
  { id: 's07', kind: 'desk', clip: 'raw-install.mp4', fromPhone: true, start: 1, where: 'Any phone or computer' },
  { id: 's08', kind: 'scene', scene: 'accuracy', where: 'Accuracy' },
  { id: 's09', kind: 'desk', clip: 'raw-lab.mp4', fromPhone: true, start: 0, where: 'Accuracy lab' },
  { id: 's10', kind: 'scene', scene: 'safety', where: 'Safety and privacy' },
  { id: 's11', kind: 'scene', scene: 'different', where: 'What\'s different' },
  // s11b ('How I built it') was removed Dec 27: it had no voice (20 s of silence) and Lucas said most of it wasn't true.
  // The AI credit is now a line on the end card.
  { id: 's12', kind: 'scene', scene: 'next', where: 'Next steps' },
  { id: 's13', kind: 'scene', scene: 'end', where: 'Try it', extra: 3 },
];

// Camera spots. Put your footage in tools/video/cam/ and run this again:
//   cam/s00.mp4                                  you saying hi: fills the big frame in "Meet the maker", its sound is the voice
//   cam/sNN.mp4                                  you saying line sNN: its sound becomes the voice, its picture fills the camera bubble
// Without footage, the spots show where the camera goes.
const CAM = join(HERE, 'cam'), BUB = { x: 1570, y: 50, size: 300 };
const CHAPTER = { s02: 0, s03: 1, s04: 2, s05: 3, s06: 4, s07: 5, s08: 6, s09: 6, s10: 7, s11: 8, s12: 9 };
const NO_BUBBLE = new Set(['s01', 's00', 's13']);
const LIGHT = new Set(['s02', 's04', 's08', 's10', 's11', 's12']); // paper pages: faded, see-through sidebar
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--hide-scrollbars'] });
const MASK = join(SEG, 'mask.png');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${BUB.size - 12}x${BUB.size - 12}`, '-vf', `format=gray,geq=lum='255*lte(hypot(X-${(BUB.size - 12) / 2},Y-${(BUB.size - 12) / 2}),${(BUB.size - 12) / 2 - 1})'`, '-frames:v', '1', MASK]);
let TEAM_FRAMES = [];
{
  const p = await browser.newPage(); await p.setViewport({ width: 1920, height: 1080 });
  await p.goto(`${BASE}tools/video/scenes.html?s=team&pro=1`, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 3500));
  TEAM_FRAMES = await p.evaluate(() => [...document.querySelectorAll('#team .camframe')].map(e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + 4), y: Math.round(r.y + 4), w: Math.round(r.width - 8), h: Math.round(r.height - 8) }; }));
  await p.close();
}
async function shot(url, png) {
  const p = await browser.newPage();
  await p.setViewport({ width: 1920, height: 1080 });
  await p.goto(url, { waitUntil: 'networkidle0' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: png, omitBackground: true });
  await p.close();
  return png;
}
async function recordScene(name, scene, seconds) {
  const out = join(SEG, name + '-v.mp4');
  const p = await browser.newPage();
  await p.setViewport({ width: 1920, height: 1080 });
  await p.goto(`${BASE}tools/video/scenes.html?s=${scene}&pro=1&side=1`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => document.fonts.ready);
  const raw = join(SEG, name + '.raw.webm');
  const rec = await p.screencast({ path: raw });
  await sleep(seconds * 1000 + 300);
  await rec.stop(); await p.close(); await sleep(300);
  ff(['-i', raw, '-t', seconds.toFixed(3), '-vf', 'fps=30,scale=1920:1080,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-an', out]);
  rmSync(raw);
  return out;
}

// captions: short chunks, timed by their share of the line
function chunks(text) {
  const words = text.split(/\s+/), out = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    const n = cur.length, end = /[.,:;?!]$/.test(w);
    if (n >= 8 || (end && n >= 4)) { out.push(cur.join(' ')); cur = []; }
  }
  if (cur.length) { if (cur.length < 3 && out.length) out[out.length - 1] += ' ' + cur.join(' '); else out.push(cur.join(' ')); }
  return out;
}

const srt = [], segs = [], auds = [];
// the wipe: 40px yellow | 1920px ink | 40px yellow. It covers the cut between scenes.
const WIPE = join(SEG, 'wipe.png'), W = 0.5;
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xf5c518:s=2000x1080', '-vf', "drawbox=x=40:y=0:w=1920:h=1080:color=0x0d1321:t=fill", '-frames:v', '1', WIPE]);
function wipe(idx, last, D, first, final) {
  const e = (u) => `(${u})*(${u})*(3-2*(${u}))`; // smooth in and out
  const inX = `-40+1960*${e(`t/${W}`)}`, outX = `-2000+1960*${e(`(t-${(D - W).toFixed(3)})/${W}`)}`;
  const x = `if(lt(t,${W}),${first ? 3000 : inX},if(gt(t,${(D - W).toFixed(3)}),${final ? 3000 : outX},3000))`;
  let f = `;[c${last}][${idx}:v]overlay=x='${x}':y=0:eval=frame[w]`;
  f += first ? `;[w]fade=t=in:st=0:d=0.6` : `;[w]null`;
  f += final ? `,fade=t=out:st=${(D - 1).toFixed(3)}:d=1` : '';
  return f + `,format=yuv420p[v]`;
}
let clock = 0;
const ts = (s) => { const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, x = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };

for (const sc of SCENES) {
  const line = NARR.find(n => n.id === sc.id);
  const camLine = join(CAM, sc.id + '.mp4');
  let vo = join(HERE, 'vo', sc.id + '.wav');
  if (existsSync(camLine)) { vo = join(SEG, sc.id + '-camvoice.wav'); ff(['-i', camLine, '-vn', '-ar', '48000', '-ac', '1', vo]); }
  else if (sc.silent) { vo = join(SEG, sc.id + '-silent.wav'); ff(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(sc.silent), vo]); }
  const quiet = !existsSync(camLine) && !!sc.silent; // a picture-only scene: no captions
  const voDur = dur(vo);
  const D = Math.max(5, LEAD + voDur + TAIL + (sc.extra || 0));
  const capped0 = join(SEG, sc.id + '-c.mp4'), a0 = join(SEG, sc.id + '-a.wav');
  if (existsSync(capped0) && existsSync(a0) && !process.env.REDO) {
    // already built: only the caption timings are needed again
    const cs = quiet ? [] : chunks(line.cap || line.text), total = cs.reduce((x, c) => x + c.length, 0);
    let t = LEAD;
    cs.forEach((c, i) => { const len = voDur * c.length / total; srt.push({ a: clock + t, b: clock + (i === cs.length - 1 ? LEAD + voDur + 0.6 : t + len), t: c }); t += len; });
    segs.push(capped0); auds.push(a0); clock += D; console.log(sc.id, 'kept'); continue;
  }
  // 1. the picture
  let base;
  const old = join(SEG, sc.id + '-v.mp4');
  if (sc.kind === 'scene') base = existsSync(old) && !process.env.REDO && dur(old) >= D - 0.05 ? old : await recordScene(sc.id, sc.scene, D);
  else if (sc.kind === 'phone') {
    const src = join(PHONE, sc.clip), len = dur(src), speed = Math.max(1, (len - 0.5) / D);
    const stages = [];
    for (let n = 0; n <= sc.items.length; n++) {
      stages.push(await shot(`${BASE}tools/video/scenes.html?s=panel&k=${encodeURIComponent(sc.k)}&h=${encodeURIComponent(sc.h)}&items=${encodeURIComponent(JSON.stringify(sc.items))}&n=${n}&pro=1`, join(SEG, `${sc.id}-panel${n}.png`)));
    }
    base = join(SEG, sc.id + '-v.mp4');
    const step = (D - 1.5) / sc.items.length;
    let fc = `color=c=0x0d1321:s=1920x1080:r=30:d=${D.toFixed(3)}[bg];[0:v]setpts=PTS/${speed.toFixed(4)},crop=462:1000:729:40,scale=400:866,fps=30[ph];[bg][ph]overlay=1010:46:shortest=0[a0]`;
    const inputs = ['-i', src];
    stages.forEach((png, n) => {
      inputs.push('-loop', '1', '-t', D.toFixed(3), '-i', png);
      const a = n === 0 ? 0 : 0.6 + (n - 1) * step, b = n === stages.length - 1 ? D + 1 : 0.6 + n * step;
      fc += `;[a${n}][${n + 1}:v]overlay=0:0:enable='between(t,${a.toFixed(2)},${b.toFixed(2)})'[a${n + 1}]`;
    });
    let outLabel = `a${stages.length}`;
    if (sc.shakeAt != null) {
      // the phone buzzes: three short shakes when the alarm shows, with yellow buzz marks beside it
      const T = sc.shakeAt / speed, on = [0, 0.85, 1.7].map(o => `between(t,${(T + o).toFixed(2)},${(T + o + 0.6).toFixed(2)})`).join('+');
      fc += `;[${outLabel}]split[sa][sb];[sb]crop=440:906:990:26[pz];[sa]drawbox=x=990:y=26:w=440:h=906:color=0x0d1321:t=fill:enable='${on}'` +
        `,drawbox=x=950:y=360:w=10:h=200:color=0xf5c518:t=fill:enable='${on}',drawbox=x=926:y=400:w=10:h=120:color=0xf5c518:t=fill:enable='${on}'` +
        `,drawbox=x=1460:y=360:w=10:h=200:color=0xf5c518:t=fill:enable='${on}',drawbox=x=1484:y=400:w=10:h=120:color=0xf5c518:t=fill:enable='${on}'[sc];` +
        `[sc][pz]overlay=x='990+if(${on},10*sin(2*PI*20*t),0)':y=26:eval=frame[shk]`;
      outLabel = 'shk';
    }
    ff([...inputs, '-filter_complex', fc, '-map', `[${outLabel}]`, '-t', D.toFixed(3), '-r', '30', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', base]);
  } else {
    const src = join(sc.fromPhone ? PHONE : DESK, sc.clip);
    base = join(SEG, sc.id + '-v.mp4');
    ff(['-ss', String(sc.start || 0), '-i', src, '-t', D.toFixed(3), '-vf', 'fps=30,scale=1500:844,pad=1520:1080:10:118:color=0x0d1321,pad=1920:1080:0:0:color=0x0d1321,tpad=stop_mode=clone:stop_duration=30,format=yuv420p', '-t', D.toFixed(3), '-c:v', 'libx264', '-crf', '18', '-an', base]);
  }
  // 2. captions on top
  const cs = quiet ? [] : chunks(line.cap || line.text), total = cs.reduce((a, c) => a + c.length, 0);
  let t = LEAD, fc = '[0:v]null[c0]';
  const extra = []; // camera layers, added after the wipe input
  const nIn = () => cs.length + 2 + extra.filter(x => x === '-i').length; // count inputs, not arguments
  let camChain = '';
  if (!NO_BUBBLE.has(sc.id)) {
    const png = await shot(`${BASE}tools/video/scenes.html?s=cam&pro=1${LIGHT.has(sc.id) ? '&light=1' : ''}${quiet ? '&nobub=1' : ''}&ch=${CHAPTER[sc.id]}`, join(SEG, `${sc.id}-cam.png`));
    let k = nIn(); extra.push('-loop', '1', '-t', D.toFixed(3), '-i', png);
    camChain += `;[c0]null[k0];[k0][${k}:v]overlay=0:0[k1]`;
    if (existsSync(camLine)) {
      const inner = BUB.size - 12;
      const f = nIn(); extra.push('-i', camLine);
      const m = nIn(); extra.push('-loop', '1', '-t', D.toFixed(3), '-i', MASK);
      camChain += `;[${f}:v]scale=${inner}:${inner}:force_original_aspect_ratio=increase,crop=${inner}:${inner},setsar=1,tpad=start_duration=${LEAD}:start_mode=clone:stop_mode=clone:stop_duration=60,format=rgba[ff];[${m}:v]format=gray[mm];[ff][mm]alphamerge[fm];[k1][fm]overlay=${BUB.x + 6}:${BUB.y + 6}:shortest=0[k2]`;
    } else camChain += ';[k1]null[k2]';
  } else if (sc.team) {
    camChain += ';[c0]null[k0]';
    let last = 'k0';
    TEAM_FRAMES.forEach((fr, i) => {
      const file = camLine;
      if (!existsSync(file)) return;
      const f = nIn(); extra.push('-i', file);
      camChain += `;[${f}:v]scale=${fr.w}:${fr.h}:force_original_aspect_ratio=increase,crop=${fr.w}:${fr.h},setsar=1,tpad=start_duration=${LEAD}:start_mode=clone:stop_mode=clone:stop_duration=60[t${i}];[${last}][t${i}]overlay=${fr.x}:${fr.y}:shortest=0[tt${i}]`;
      last = `tt${i}`;
    });
    camChain += `;[${last}]null[k2]`;
  } else camChain += ';[c0]null[k2]';
  const inputs = ['-i', base];
  cs.forEach((c, i) => {
    const len = voDur * c.length / total, a = t, b = i === cs.length - 1 ? LEAD + voDur + 0.6 : t + len;
    const png = join(SEG, `${sc.id}-cap${i}.png`);
    inputs.push('-loop', '1', '-t', D.toFixed(3), '-i', png);
    srt.push({ a: clock + a, b: clock + b, t: c });
    fc += `;[${i === 0 ? 'k2' : 'c' + i}][${i + 1}:v]overlay=0:0:enable='between(t,${a.toFixed(2)},${b.toFixed(2)})'[c${i + 1}]`;
    t += len;
  });
  for (let i = 0; i < cs.length; i++) await shot(`${BASE}tools/video/scenes.html?s=cap&pro=1${NO_BUBBLE.has(sc.id) ? '' : '&side=1'}&who=${encodeURIComponent(line.speaker)}&where=${encodeURIComponent(sc.where)}&t=${encodeURIComponent(cs[i])}`, join(SEG, `${sc.id}-cap${i}.png`));
  inputs.push('-loop', '1', '-t', D.toFixed(3), '-i', WIPE, ...extra);
  fc = fc.replace('[0:v]null[c0]', '[0:v]null[c0]' + camChain);
  if (!cs.length) fc += ';[k2]null[cS]';
  const capped = join(SEG, sc.id + '-c.mp4');
  ff([...inputs, '-filter_complex', fc + wipe(cs.length + 1, cs.length ? cs.length : 'S', D, sc === SCENES[0], sc === SCENES[SCENES.length - 1]), '-map', '[v]', '-t', D.toFixed(3), '-r', '30', '-video_track_timescale', '15360', '-c:v', 'libx264', '-crf', '18', capped]);
  segs.push(capped);
  // 3. the voice, placed after the lead-in
  const a = join(SEG, sc.id + '-a.wav');
  ff(['-i', vo, '-af', `adelay=${Math.round(LEAD * 1000)}:all=1,apad,aresample=48000,aformat=channel_layouts=stereo`, '-t', D.toFixed(3), a]);
  auds.push(a);
  clock += D;
  console.log(sc.id, D.toFixed(1), 's');
}
await browser.close();

// join pictures, join voices, mix the music under the voice (it ducks while someone talks)
writeFileSync(join(SEG, 'v.txt'), segs.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
writeFileSync(join(SEG, 'a.txt'), auds.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
const vJoined = join(SEG, 'video.mp4'), aJoined = join(SEG, 'voice.wav');
ff(['-f', 'concat', '-safe', '0', '-i', join(SEG, 'v.txt'), '-c', 'copy', vJoined]);
ff(['-f', 'concat', '-safe', '0', '-i', join(SEG, 'a.txt'), '-c', 'copy', aJoined]);
const final = join(WORK, 'Sightline-video.mp4');
ff(['-i', vJoined, '-i', aJoined, '-i', join(WORK, 'music.wav'), '-filter_complex',
  `[2:a]atrim=0:${clock.toFixed(3)},volume=0.55,afade=t=out:st=${(clock - 3).toFixed(3)}:d=3[m];[1:a]asplit=2[v1][v2];[m][v1]sidechaincompress=threshold=0.015:ratio=10:attack=15:release=500[md];[md][v2]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`,
  '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', final]);
writeFileSync(join(WORK, 'Sightline-video.srt'), srt.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.t}\n`).join('\n'));
console.log('made', final, clock.toFixed(1), 's');
