// Captions for videos, calls and recordings, with the private speech AI (Whisper) on this device.
// A file: its sound is cut into 25-second pieces and written out with the time of each piece.
// This computer's sound (a video call, a video in a tab): shared with the browser's "share" picker, and
// captioned as it plays. Nothing is sent anywhere.
import { PrivateASR } from './private-asr.js';

const PIECE = 25; // seconds

// any audio or video file → 16 kHz mono
export async function decodeFile(file, maxMinutes = 60) {
  const buf = await file.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  let audio;
  try { audio = await ctx.decodeAudioData(buf); } finally { ctx.close(); }
  const seconds = Math.min(audio.duration, maxMinutes * 60);
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(seconds * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start();
  const out = await off.startRendering();
  return { samples: out.getChannelData(0), seconds, cut: audio.duration > seconds };
}
export function timeStamp(s) { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
// rough check that a piece isn't silence, so Whisper isn't asked to caption nothing (it makes things up then)
function hasSound(x) { let e = 0; for (let i = 0; i < x.length; i += 4) e += x[i] * x[i]; return Math.sqrt(e / (x.length / 4)) > 0.004; }

export class MediaCaptions {
  constructor({ onLine = () => {}, onStatus = () => {} } = {}) {
    this.onLine = onLine; this.onStatus = onStatus;
    this.asr = new PrivateASR({
      onText: t => this.onLine({ text: t, at: this.live ? (Date.now() - this.live.started) / 1000 : 0 }),
      onChange: () => { if (this.asr.state === 'loading') this.onStatus(loadingText(this.asr.progress)); },
    });
    this.cancelled = false; this.live = null;
  }
  async ready(lang, size) {
    this.onStatus('Getting the speech AI ready…');
    await this.asr.load(lang, size);
  }
  async captionFile(file, lang, size) {
    this.cancelled = false;
    this.onStatus('Reading the file…');
    const { samples, seconds, cut } = await decodeFile(file);
    await this.ready(lang, size);
    const n = Math.ceil(samples.length / (PIECE * 16000));
    let lines = 0;
    for (let i = 0; i < n && !this.cancelled; i++) {
      this.onStatus(`Captioning ${timeStamp(i * PIECE)} of ${timeStamp(seconds)}…`);
      const piece = samples.slice(i * PIECE * 16000, (i + 1) * PIECE * 16000);
      if (!hasSound(piece)) continue;
      const text = await this.asr.transcribe(piece);
      if (text) { lines++; this.onLine({ text, at: i * PIECE }); }
    }
    this.onStatus(this.cancelled ? 'Stopped.' : lines ? `Done: ${timeStamp(seconds)} captioned${cut ? ' (the first hour)' : ''}.` : 'Done. No speech was found in this file.');
    return lines;
  }
  // the sound of a tab, a window or the whole screen, through the browser's share picker
  static get canShareAudio() { return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent); }
  async captionShared(lang, size) {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false }, systemAudio: 'include' });
    const track = stream.getAudioTracks()[0];
    if (!track) { stream.getTracks().forEach(t => t.stop()); throw new Error('No sound was shared. Share again and turn on "Share tab audio" (or "Share system audio").'); }
    stream.getVideoTracks().forEach(t => t.stop()); // only the sound is used
    await this.ready(lang, size);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(new MediaStream([track]));
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = e => this.asr.push(e.inputBuffer.getChannelData(0), ctx.sampleRate);
    src.connect(proc); proc.connect(ctx.destination);
    this.live = { ctx, src, proc, track, started: Date.now() };
    track.addEventListener('ended', () => this.stop());
    this.onStatus('Captioning the shared sound. Captions appear a few seconds after the words.');
  }
  stop() {
    this.cancelled = true;
    const l = this.live;
    if (l) { this.live = null; try { l.proc.disconnect(); l.src.disconnect(); l.track.stop(); l.ctx.close(); } catch { /* already stopped */ } this.asr.stop(); this.onStatus('Stopped.'); }
  }
}
function loadingText(p) {
  if (p && p.total) return `Downloading the speech AI, once: ${Math.round(p.loaded / 1e6)} of ${Math.round(p.total / 1e6)} MB.`;
  return 'Getting the speech AI ready…';
}
