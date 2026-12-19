// WSOLA: solapa fragmentos a su frecuencia original. El desplazamiento elegido
// sobre la mezcla es común a todas las pistas y a ambos canales estéreo.
export function alignOverlap(reference, search, center) {
  let best = center, max = -Infinity;
  function score(offset, stride) {
    let cross = 0, power = 0;
    for (let i = 0; i < reference.length; i += stride) {
      const sample = search[offset + i];
      cross += sample * reference[i];
      power += sample * sample;
    }
    return cross / Math.sqrt(power + 1e-12);
  }
  for (let i = 0; i <= 2 * center; i += 4) {
    const value = score(i, 8);
    if (value > max || (value === max && Math.abs(center - i) < Math.abs(center - best))) {
      best = i;
      max = value;
    }
  }
  const coarse = best;
  max = -Infinity;
  for (let i = Math.max(0, coarse - 4); i <= Math.min(2 * center, coarse + 4); i++) {
    const value = score(i, 2);
    if (value > max || (value === max && Math.abs(center - i) < Math.abs(center - best))) {
      best = i;
      max = value;
    }
  }
  return best - center;
}

export function startStems(audio, channels, { offset, start, speed, a, b }) {
  const rate = audio.sampleRate;
  const hop = Math.round(rate * 0.035);
  const radius = Math.round(rate * 0.014);
  const first = b ? Math.round(a * rate) : 0;
  const end = b ? Math.round(b * rate) : channels[0].buffer.length;
  const wrap = frame => b ? first + ((frame - first) % (end - first) + end - first) % (end - first) : frame;
  const nodes = new Set();
  let timer;
  function schedule(when, frame, grain) {
    for (const { buffer, gain } of channels) {
      const node = audio.createBufferSource();
      node.buffer = buffer;
      if (b) { node.loop = true; node.loopStart = a; node.loopEnd = b; }
      if (grain) {
        const envelope = audio.createGain();
        envelope.gain.setValueAtTime(when === start ? 1 : 0, when);
        envelope.gain.linearRampToValueAtTime(1, when + hop / rate);
        envelope.gain.linearRampToValueAtTime(0, when + 2 * hop / rate);
        node.connect(envelope).connect(gain);
        node.start(when, wrap(frame) / rate, 2 * hop / rate);
      } else {
        node.connect(gain);
        node.start(when, offset);
      }
      nodes.add(node);
      node.onended = () => nodes.delete(node);
    }
  }

  const ref = new Float32Array(hop);
  const search = new Float32Array(hop + 2 * radius);
  const scratch = new Float32Array(search.length);
  function mix(target, frame) {
    target.fill(0);
    for (const c of channels) {
      if (c.muted || !c.volume) continue;
      for (let i = 0; i < target.length;) {
        const at = wrap(frame + i);
        if (at < 0) { i = Math.min(target.length, i - at); continue; }
        if (at >= end) break;
        const count = Math.min(end - at, target.length - i);
        c.buffer.copyFromChannel(scratch.subarray(0, count), 0, at);
        for (let k = 0; k < count; k++) target[i + k] += scratch[k] * c.volume;
        i += count;
      }
    }
  }
  let index = 0, previous;
  function pump() {
    // Si la pestaña se ha suspendido, retoma el reloj sin acumular fragmentos.
    const next = Math.ceil((audio.currentTime - start) * rate / hop);
    if (index < next) { index = next; previous = undefined; }
    while (start + index * hop / rate < audio.currentTime + 0.24) {
      const nominal = Math.round(offset * rate + index * hop * speed);
      if (!b && nominal >= end) return;
      let frame = nominal;
      if (previous != null) {
        mix(ref, previous + hop);
        mix(search, nominal - radius);
        frame += alignOverlap(ref, search, radius);
      }
      if (!b) frame = Math.max(0, Math.min(end - 1, frame));
      schedule(start + index * hop / rate, frame, true);
      previous = frame;
      index++;
    }
    timer = setTimeout(pump, 55);
  }
  if (speed === 1) schedule(start, 0, false);
  else pump();
  return () => {
    clearTimeout(timer);
    for (const node of nodes) { node.stop(); node.disconnect(); }
    nodes.clear();
  };
}
