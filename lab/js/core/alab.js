/**
 * Protocolo ALAB v2 del puente WASAPI de AudioLab (cabecera de 28 bytes y
 * muestras float32 entrelazadas) y montaje de una toma a partir de sus paquetes.
 */

const HEADER = 28;

/** @returns {{sampleRate:number, time:number, samples:Float32Array}|null} `time` es el inicio del bloque (s epoch). */
export function parseAlab(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER) return null;
  const view = new DataView(buffer);
  if (String.fromCharCode(...new Uint8Array(buffer, 0, 4)) !== 'ALAB' || view.getUint8(4) !== 2) return null;
  const channels = view.getUint16(6, true);
  const sampleRate = view.getUint32(8, true);
  const frames = view.getUint32(12, true);
  if (!channels || !sampleRate || buffer.byteLength < HEADER + frames * channels * 4) return null;
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let c = 0; c < channels; c += 1) sum += view.getFloat32(HEADER + (i * channels + c) * 4, true);
    samples[i] = sum / channels;
  }
  // El puente sella el paquete cuando termina de capturarlo.
  return { sampleRate, time: view.getFloat64(20, true) - frames / sampleRate, samples };
}

/**
 * Une los bloques en una señal continua. El loopback no manda nada mientras
 * no suena nada: esos huecos se rellenan con silencio según la hora de captura.
 * @returns {{samples:Float32Array, sampleRate:number, start:number}|null}
 */
export function assembleTake(packets) {
  if (!packets.length) return null;
  const { sampleRate, time: start } = packets[0];
  const placed = [];
  let end = 0;
  for (const p of packets) {
    if (p.sampleRate !== sampleRate) continue;
    const stamped = Math.round((p.time - start) * sampleRate);
    // Las pequeñas irregularidades del reloj no abren cortes en una señal seguida.
    const at = Math.abs(stamped - end) < sampleRate * 0.03 ? end : Math.max(end, stamped);
    placed.push({ at, samples: p.samples });
    end = at + p.samples.length;
  }
  const samples = new Float32Array(end);
  for (const p of placed) samples.set(p.samples, p.at);
  return { samples, sampleRate, start };
}

/** Paso bajo de dos polos: fuera el clic del metrónomo y el ruido de cuerdas. */
export function lowpass(samples, sampleRate, cutoff = 900) {
  const k = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
  const out = new Float32Array(samples.length);
  let a = 0;
  let b = 0;
  for (let i = 0; i < samples.length; i += 1) {
    a += k * (samples[i] - a);
    b += k * (a - b);
    out[i] = b;
  }
  return out;
}
