import { openMic, createRecorder } from './mic.js';
import { detectPitch, rms } from '../core/pitch.js';

// Una toma local. El flujo se cierra al terminar incluso si se abandona la pantalla.
export function practiceMic(ctx) {
  let disposed = false, finish = null, replay = null, raw = null, generation = 0;
  function stop() {
    generation++;
    finish?.();
    replay?.stop();
    replay = null;
    raw = null;
  }
  ctx.onCleanup(() => { disposed = true; stop(); });
  async function capture(seconds, onFrame, prepare = 2) {
    stop();
    const request = generation;
    const mic = await openMic(ctx.engine, { fftSize: 2048 });
    if (disposed || generation !== request) { mic.close(); return null; }
    const buffer = new Float32Array(2048);
    const track = [];
    let recorder, timer;
    try {
      recorder = createRecorder(ctx.engine, mic.source);
      const start = performance.now() + prepare * 1000;
      let listening = false;
      const complete = await new Promise((resolve, reject) => {
        finish = () => resolve(false);
        timer = setInterval(() => {
          try {
            const t = (performance.now() - start) / 1000;
            if (t < 0) { onFrame(t); return; }
            if (!listening) { recorder.start(); listening = true; ctx.engine.notePlaying('academy-mic', true); }
            mic.analyser.getFloatTimeDomainData(buffer);
            const freq = detectPitch(buffer, ctx.engine.ctx.sampleRate, { minFreq: 65, maxFreq: 1700, threshold: .006 });
            track.push({ t, freq, level: rms(buffer) });
            onFrame(t, freq);
            if (t >= seconds) resolve(true);
          } catch (e) { reject(e); }
        }, 20);
      });
      if (!complete) return null;
      raw = recorder.stop();
      return track;
    } finally {
      clearInterval(timer);
      finish = null;
      mic.close();
      recorder?.dispose();
      ctx.engine.notePlaying('academy-mic', false);
    }
  }
  function play() {
    if (!raw?.samples.length) return;
    replay?.stop();
    const audio = ctx.engine.ctx;
    const data = audio.createBuffer(1, raw.samples.length, raw.sampleRate);
    data.copyToChannel(raw.samples, 0);
    replay = audio.createBufferSource();
    replay.buffer = data;
    replay.connect(audio.destination);
    replay.start();
  }
  return { capture, stop, play, recording: () => raw };
}
