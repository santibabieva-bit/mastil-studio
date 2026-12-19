/**
 * Entradas de audio para evaluar el bajo: un dispositivo del sistema (interfaz,
 * micrófono, Voicemeeter) o lo que sale de Cubase a través del puente WASAPI.
 * Las dos se usan igual: `level()`, `start()`, `stop()` → toma, `close()`.
 */

import { assembleTake, lowpass, parseAlab } from '../core/alab.js';
import { rms } from '../core/pitch.js';
import { createRecorder, openMic } from './mic.js';

export const BRIDGE_URL = 'ws://127.0.0.1:8765';

export async function openDeviceInput(engine, deviceId = '') {
  const mic = await openMic(engine, { deviceId });
  // Fuera agudos: el clic y el ruido de cuerdas no cuentan como ataques.
  const low = engine.ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 900;
  mic.source.connect(low);
  const recorder = createRecorder(engine, low);
  const buffer = new Float32Array(mic.analyser.fftSize);
  return {
    name: mic.stream.getAudioTracks()[0]?.label ?? '',
    level() { mic.analyser.getFloatTimeDomainData(buffer); return rms(buffer); },
    start: () => recorder.start(),
    stop: () => recorder.stop(),
    close() { recorder.dispose(); mic.close(); },
  };
}

export async function openBridgeInput(engine, url = BRIDGE_URL) {
  await engine.ensure();
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  let name = '';
  let recording = null;
  let last = { level: 0, at: 0 };
  /** Hora del reloj de audio que corresponde a un instante epoch. */
  const toContext = (epoch) => engine.time - (Date.now() / 1000 - epoch);
  let zero = null;

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new Error('El puente no responde.')); }, 2500);
    socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string') {
        const message = JSON.parse(event.data);
        if (message.type === 'hello') { name = message.device_name; clearTimeout(timer); resolve(); }
        return;
      }
      const packet = parseAlab(event.data);
      if (!packet) return;
      last = { level: rms(packet.samples), at: performance.now() };
      if (recording) {
        // Se fija la correspondencia de relojes con el primer bloque de la toma.
        zero ??= toContext(packet.time);
        recording.push(packet);
      }
    });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('No hay puente escuchando.')); });
  });

  return {
    name,
    level: () => (performance.now() - last.at < 250 ? last.level : 0),
    start() { recording = []; zero = null; },
    stop() {
      const take = assembleTake(recording ?? []);
      recording = null;
      if (!take) return { samples: new Float32Array(0), sampleRate: 48000, toContextTime: (s) => s };
      const base = zero;
      return { samples: lowpass(take.samples, take.sampleRate), sampleRate: take.sampleRate, toContextTime: (s) => base + s };
    },
    close() { recording = null; socket.close(); },
  };
}
