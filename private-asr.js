// Private captions: cuts the microphone's sound into utterances and has Whisper (asr-worker.js)
// turn each one into words, on the phone. One run at a time. Whisper always works on a 30-second window,
// so a short utterance costs nearly as much as a long one: when several are waiting, they go in one run
// (with a short pause between), which lets a slow phone catch up instead of falling further behind.
import { SpeechSegmenter, cleanAsrText, asrModelFor, normalizeSpeech } from './core.js';

export class PrivateASR {
  constructor({ onText, onChange } = {}) {
    this.onText = onText || (() => {});
    this.onChange = onChange || (() => {});
    this.state = 'off'; // off | loading | ready | failed
    this.progress = null; this.error = '';
    this.segmenter = new SpeechSegmenter();
    this.queue = []; this.busy = false; this.id = 0; this.worker = null; this.model = ''; this.language = null;
    this.stats = { utterances: 0, runs: 0, seconds: 0, ms: 0, dropped: 0 };
  }
  get talking() { return this.segmenter.talking; }
  get working() { return this.busy || this.queue.length > 0; }
  // Tests can stand in for the model: window.__echoFakeASR(samples) → Promise<text>
  get fake() { return typeof window !== 'undefined' && typeof window.__echoFakeASR === 'function' ? window.__echoFakeASR : null; }

  load(lang, size) {
    const { model, language } = asrModelFor(lang, size);
    this.language = language;
    if (this.fake) { this.state = 'ready'; this.onChange(); return Promise.resolve(); }
    if (this.state === 'ready' && this.model === model) return Promise.resolve();
    if (this.loading && this.model === model) return this.loading;
    this.model = model; this.state = 'loading'; this.progress = null; this.error = ''; this.onChange();
    if (!this.worker) {
      this.worker = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = e => this.message(e.data);
      this.worker.onerror = e => this.fail(e.message || 'The speech model could not start.');
    }
    this.loading = new Promise((resolve, reject) => { this.loaded = resolve; this.rejected = reject; });
    this.loading.catch(() => {});
    this.worker.postMessage({ type: 'load', model, language });
    return this.loading;
  }
  message(m) {
    if (m.type === 'progress') { this.progress = m; this.onChange(); }
    else if (m.type === 'ready') { this.device = m.device || 'wasm'; this.state = 'ready'; this.loading = null; this.onChange(); this.loaded && this.loaded(); this.next(); }
    else if (m.type === 'text') this.done(m.text, m.ms, m.seconds);
    else if (m.type === 'error') {
      if (this.state === 'loading') this.fail(m.message);
      else { this.busy = false; if (this.waiting && this.waiting.length) this.waiting.shift()(''); this.next(); }
    }
  }
  fail(msg) {
    this.state = 'failed'; this.error = msg; this.loading = null; this.busy = false; this.queue = [];
    this.onChange(); this.rejected && this.rejected(new Error(msg));
  }
  // one block of microphone sound (one channel)
  push(block, rate) {
    if (this.state === 'off' || this.state === 'failed') return;
    const u = this.segmenter.push(block, rate);
    if (u) this.enqueue(normalizeSpeech(u.samples)); // a far-away voice, made louder for Whisper
  }
  enqueue(samples) {
    this.queue.push(samples);
    this.stats.utterances++;
    // very far behind (over 40 s waiting): skip the oldest rather than show captions minutes late
    while (this.queue.reduce((a, q) => a + q.length, 0) > 40 * 16000 && this.queue.length > 1) { this.queue.shift(); this.stats.dropped++; }
    this.onChange();
    this.next();
  }
  async next() {
    if (this.busy || !this.queue.length || this.state !== 'ready') return;
    this.busy = true;
    const samples = takeBatch(this.queue);
    const fake = this.fake;
    if (fake) {
      const t0 = performance.now();
      let text = '';
      try { text = await fake(samples); } catch { text = ''; }
      this.done(text, performance.now() - t0, samples.length / 16000);
      return;
    }
    this.worker.postMessage({ type: 'run', id: ++this.id, samples, language: this.language }, [samples.buffer]);
  }
  // One piece of sound (up to 28 s, 16 kHz), straight to Whisper: resolves with its words ('' if none).
  // For recordings and video files, which go one piece at a time instead of through the microphone's queue.
  transcribe(samples) {
    return new Promise(resolve => { (this.waiting = this.waiting || []).push(resolve); this.queue.push(samples); this.next(); });
  }
  done(text, ms, seconds) {
    this.busy = false;
    this.stats.runs++; this.stats.seconds += seconds || 0; this.stats.ms += ms || 0;
    const t = cleanAsrText(text);
    if (this.waiting && this.waiting.length) this.waiting.shift()(t);
    else if (t) this.onText(t);
    this.onChange();
    this.next();
  }
  stop() { this.segmenter.reset(); this.queue = []; this.onChange(); }
}

// Joins waiting utterances into one run of at most 28 s (Whisper's window is 30 s), 0.3 s of quiet between.
export function takeBatch(queue, max = 28 * 16000, gap = 0.3 * 16000) {
  const parts = [queue.shift()];
  let len = parts[0].length;
  while (queue.length && len + gap + queue[0].length <= max) { len += gap + queue[0].length; parts.push(queue.shift()); }
  if (parts.length === 1) return parts[0];
  const out = new Float32Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length + gap; }
  return out;
}
