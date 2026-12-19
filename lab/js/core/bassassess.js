/**
 * Evaluación de un patrón de bajo tocado: qué se esperaba, qué se ha oído (en
 * audio) y cuánto se parecen en nota, momento y duración. Sin DOM.
 */

import { detectPitch } from './pitch.js';
import { QUARTER_TICKS } from './songmodel.js';
import { patternEvents } from './basspractice.js';

/** Margen de tiempo sin penalizar y desvío a partir del cual el ritmo puntúa cero (s). */
const ON_TIME = 0.05;
const TOO_FAR = 0.18;

/** Notas esperadas, en segundos desde el primer tiempo, repitiendo el patrón. */
export function expectedNotes(pattern, { bpm, reps = 1 }) {
  const sec = 60 / bpm / QUARTER_TICKS;
  const own = patternEvents(pattern);
  return Array.from({ length: reps }, (_, rep) => own.map((e) => ({
    rep,
    start: e.start,
    s: e.s,
    f: e.f,
    midi: e.midi,
    dead: e.dead,
    attack: e.attack,
    t: (rep * pattern.length + e.start) * sec,
    dur: e.dur * sec,
  }))).flat();
}

/* ───────────── Audio → notas ───────────── */

/** RMS en ventanas de 30 ms cada 5 ms: aguanta el periodo del Mi grave (24 ms). */
function envelope(samples, sampleRate) {
  const hop = Math.round(sampleRate * 0.005);
  const win = Math.round(sampleRate * 0.03);
  const env = [];
  for (let i = 0; i + win <= samples.length; i += hop) {
    let sum = 0;
    for (let k = i; k < i + win; k += 1) sum += samples[k] * samples[k];
    env.push(Math.sqrt(sum / win));
  }
  return { env, hop, win };
}

/**
 * @returns {{t:number, dur:number, midi:number|null}[]} un elemento por ataque;
 *   `midi` es null si no se distingue la altura (nota apagada o golpe).
 */
export function hearNotes(samples, sampleRate, { gate = 0.008 } = {}) {
  const { env, hop, win } = envelope(samples, sampleRate);
  if (!env.length) return [];
  const quiet = [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.1)];
  const floor = Math.max(gate, Math.min(quiet * 3, 0.03));
  const before = (i) => (i === 0 ? 0 : Math.min(...env.slice(Math.max(0, i - 12), i)));
  const rise = env.map((v, i) => (v > floor ? v / Math.max(before(i), floor * 0.6) : 0));
  const attacks = [];
  for (let i = 0; i < env.length; i += 1) {
    if (rise[i] < 1.5) continue;
    // Desde donde empieza a subir hasta que deja de crecer: un solo ataque.
    let j = i;
    while (j + 1 < env.length && env[j + 1] > env[j] * 1.01) j += 1;
    const level = Math.max(...env.slice(i, j + 4));
    const prior = before(i);
    const limit = Math.max(prior * 1.5, level * 0.25);
    let at = i * hop;
    const end = Math.min(samples.length, i * hop + win * 2);
    while (at < end && Math.abs(samples[at]) < limit) at += 1;
    if (!attacks.length || (at - attacks[attacks.length - 1].at) / sampleRate > 0.08) attacks.push({ at, i });
    i = Math.max(i, j);
  }

  return attacks.map((attack, n) => {
    const next = attacks[n + 1]?.at ?? samples.length;
    // La altura se mide pasado el golpe de la púa o el dedo.
    const from = attack.at + Math.round(sampleRate * 0.025);
    const size = Math.min(Math.round(sampleRate * 0.11), next - from);
    const freq = size > sampleRate * 0.05
      ? detectPitch(samples.subarray(from, from + size), sampleRate, { minFreq: 36, maxFreq: 500, threshold: 0.004 })
      : null;
    const first = Math.floor(attack.at / hop);
    const last = Math.min(env.length, Math.floor(next / hop));
    let peak = 0;
    for (let i = first; i < Math.min(last, first + 24); i += 1) peak = Math.max(peak, env[i]);
    let i = first + 8;
    while (i < last && env[i] > Math.max(peak * 0.2, floor * 0.7)) i += 1;
    // La ventana mira 30 ms por delante: el silencio empieza hacia su mitad.
    const stop = i >= last ? next : Math.min(next, i * hop + win / 2);
    return {
      t: attack.at / sampleRate,
      dur: (stop - attack.at) / sampleRate,
      midi: freq ? Math.round(69 + 12 * Math.log2(freq / 440)) : null,
    };
  });
}

/* ───────────── Comparación ───────────── */

const clamp = (v) => Math.max(0, Math.min(1, v));
const percent = (list) => (list.length ? Math.round((100 * list.reduce((a, b) => a + b, 0)) / list.length) : null);

/**
 * @param {object[]} expected de `expectedNotes`
 * @param {{t:number,dur:number,midi:number|null}[]} heard tiempos respecto al primer tiempo
 * @param {{latency?:number}} o segundos que tarda la señal en llegar (se descuentan)
 */
export function assessBass(expected, heard, { latency = 0 } = {}) {
  const played = heard.map((n) => ({ ...n, t: n.t - latency, used: false }));
  // Primero las parejas más cercanas en el tiempo: una nota de más no desplaza a las demás.
  const pairs = [];
  expected.forEach((e, i) => played.forEach((p, j) => {
    const dev = p.t - e.t;
    if (Math.abs(dev) <= TOO_FAR) pairs.push({ i, j, cost: Math.abs(dev) + (p.midi != null && p.midi % 12 !== e.midi % 12 ? 0.04 : 0) });
  }));
  const match = new Map();
  for (const { i, j } of pairs.sort((a, b) => a.cost - b.cost)) {
    if (match.has(i) || played[j].used) continue;
    played[j].used = true;
    match.set(i, played[j]);
  }

  const notes = expected.map((e, i) => {
    let got = match.get(i);
    let timed = Boolean(got);
    // Ligados y slides no se vuelven a atacar: se busca su altura dentro de la nota anterior.
    if (!got && !e.attack) got = played.find((p) => p.t <= e.t + TOO_FAR && p.t + p.dur >= e.t);
    if (!got) return { ...e, heard: null, pitch: e.attack ? 0 : null, timing: e.attack ? 0 : null, length: e.attack ? 0 : null, dev: null };
    const octave = got.midi != null && got.midi !== e.midi && got.midi % 12 === e.midi % 12;
    const pitch = e.dead || (!e.attack && !timed) ? null : got.midi != null && got.midi % 12 === e.midi % 12 ? 1 : 0;
    const dev = timed ? got.t - e.t : null;
    let length = null;
    let held = null;
    if (!e.dead && e.attack) {
      held = got.dur / e.dur;
      const slack = Math.max(0.09, e.dur * 0.35);
      const off = Math.max(0, Math.abs(got.dur - e.dur) - slack);
      length = clamp(1 - off / Math.max(0.12, e.dur * 0.5));
    }
    return {
      ...e,
      heard: got.midi,
      octave,
      pitch,
      timing: dev == null ? null : clamp(1 - (Math.abs(dev) - ON_TIME) / (TOO_FAR - ON_TIME)),
      length,
      dev,
      held,
    };
  });

  const values = (key) => notes.map((n) => n[key]).filter((v) => v != null);
  const extra = played.filter((p) => !p.used && p.t > -TOO_FAR).length;
  const pitch = percent(values('pitch'));
  const timing = percent(values('timing'));
  const length = percent(values('length'));
  const parts = [[pitch, 0.5], [timing, 0.3], [length, 0.2]].filter(([v]) => v != null);
  const base = parts.reduce((a, [v, w]) => a + v * w, 0) / (parts.reduce((a, [, w]) => a + w, 0) || 1);
  const total = Math.max(0, Math.round(base - (20 * extra) / Math.max(1, expected.length)));
  const devs = values('dev').sort((a, b) => a - b);
  return {
    total,
    pitch,
    timing,
    length,
    extra,
    notes,
    missed: notes.filter((n) => n.attack && n.heard == null && n.dev == null).length,
    /** Desfase típico en segundos: positivo, tarde. */
    offset: devs.length ? devs[Math.floor(devs.length / 2)] : 0,
  };
}

/** Qué fallar primero: una frase por problema, en orden de ejecución. */
export function assessmentAdvice(result, nameOf) {
  const out = [];
  result.notes.forEach((n, i) => {
    const where = `Nota ${i + 1} (${nameOf(n.midi)}${n.rep ? `, vuelta ${n.rep + 1}` : ''})`;
    if (n.attack && n.dev == null) { out.push(`${where}: no la he oído a tiempo.`); return; }
    const faults = [];
    if (n.pitch === 0) faults.push(n.heard == null ? 'no suena clara' : `ha sonado ${nameOf(n.heard)}`);
    if (n.timing != null && n.timing < 0.8) faults.push(`${Math.round(Math.abs(n.dev) * 1000)} ms ${n.dev > 0 ? 'tarde' : 'pronto'}`);
    if (n.length != null && n.length < 0.8) faults.push(n.held < 1 ? 'demasiado corta' : 'demasiado larga');
    if (faults.length) out.push(`${where}: ${faults.join(', ')}.`);
  });
  if (result.extra) out.push(`Has tocado ${result.extra} ${result.extra === 1 ? 'nota' : 'notas'} de más (o se oye un ruido).`);
  return out;
}
