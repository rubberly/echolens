// Private captions: Whisper speech-to-text running on the phone (transformers.js + ONNX Runtime Web).
// The page sends 16 kHz utterances; nothing leaves the phone. The model (~40 MB) is downloaded once
// from Hugging Face and kept in the browser's cache, so after that it also works offline.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false;
let asr = null, loaded = '', device = 'wasm';
// A graphics card (WebGPU) runs Whisper several times faster; without one it runs on the processor.
async function hasGPU() {
  try { return !!(self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch { return false; }
}

async function load(model) {
  if (asr && loaded === model) return;
  asr = null;
  const files = {};
  const progress_callback = p => {
      if (p.status !== 'progress' || !p.file || !p.total) return;
      files[p.file] = { loaded: p.loaded, total: p.total };
      const all = Object.values(files);
      self.postMessage({ type: 'progress', loaded: all.reduce((a, f) => a + f.loaded, 0), total: all.reduce((a, f) => a + f.total, 0) });
  };
  if (await hasGPU()) {
    try {
      asr = await pipeline('automatic-speech-recognition', model, { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback });
      device = 'webgpu'; loaded = model; return;
    } catch { asr = null; /* fall back to the processor */ }
  }
  asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'wasm', progress_callback });
  device = 'wasm'; loaded = model;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      const t0 = performance.now();
      await load(data.model);
      // one tiny run warms the model up, so the first real caption isn't slow
      await asr(new Float32Array(16000), data.language ? { language: data.language, task: 'transcribe' } : {});
      self.postMessage({ type: 'ready', model: data.model, device, ms: Math.round(performance.now() - t0) });
    } else if (data.type === 'run') {
      if (!asr) throw new Error('not loaded');
      const t0 = performance.now();
      const out = await asr(data.samples, data.language ? { language: data.language, task: 'transcribe' } : {});
      self.postMessage({ type: 'text', id: data.id, text: out.text || '', ms: Math.round(performance.now() - t0), seconds: data.samples.length / 16000 });
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: data.id, message: String(e && e.message || e) });
  }
};
