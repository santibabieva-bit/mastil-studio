/**
 * Rítmica rock: quintas (power chords), palm mute, galope y riffs con cuerdas al aire.
 * Drills con el mismo formato que `drills.js` (ver su cabecera). Puro: se prueba en Node.
 *
 * Todos usan rejilla de semicorcheas (`grid: 4`): 16 pasos por compás de 4/4.
 * La púa sigue el vaivén constante de la mano: abajo en los pasos pares
 * (pulso y «y»), arriba en los impares (contratiempos de semicorchea).
 */

import { mod, pcName } from './music.js';

/** Índice de variante dentro de una lista de n (da vueltas). */
const vi = (variant, n) => ((Number(variant) || 0) % n + n) % n;

/** Traste más bajo (>= min) de la cuerda `s` con la clase de altura `pc`. */
const fretOn = (tuning, s, pc, min = 0) => {
  for (let f = min; f < min + 12; f += 1) if (mod(tuning[s] + f, 12) === pc) return f;
  return min;
};

/** Dedo según la distancia al traste del índice (0 = al aire). */
const fingerAt = (base, f) => {
  if (f === 0) return 0;
  const d = f - base;
  if (base === 0) return Math.min(4, Math.max(1, f));
  return d <= 0 ? 1 : d === 1 ? 2 : d === 2 ? 3 : 4;
};

/** Tonalidades que se escriben con bemoles (Do, Re, Mi♭, Fa, Sol, La♭, Si♭). */
const FLAT_KEYS = new Set([0, 2, 3, 5, 7, 8, 10]);
const chordName = (pc, root) => `${pcName(mod(pc, 12), FLAT_KEYS.has(mod(root, 12)) ? 'flat' : 'sharp')}5`;

/**
 * Quinta (power chord) con la fundamental en la cuerda `s`, traste `f`:
 * fundamental (dedo 1), quinta en la cuerda siguiente (dedo 3) y, si `octave`,
 * la octava dos cuerdas más arriba (dedo 4). Al aire: 0-2-2 con dedos 1-2.
 * Las distancias salen de la afinación, así vale también en Drop D.
 */
export function powerChord(tuning, s, f, { octave = false } = {}) {
  const f5 = f + 7 - (tuning[s - 1] - tuning[s]);
  const notes = [{ s: s - 1, f: f5, finger: f === 0 ? (f5 === 0 ? 0 : 1) : fingerAt(f, f5) }];
  if (octave && s >= 2) {
    const f8 = f + 12 - (tuning[s - 2] - tuning[s]);
    let finger = f === 0 ? (f8 === 0 ? 0 : 2) : fingerAt(f, f8);
    if (f > 0 && f8 === f5 && f8 - f === 2) finger = 4; // 1-3-4: el meñique en la octava
    notes.push({ s: s - 2, f: f8, finger });
  }
  return { s, f, finger: f === 0 ? 0 : 1, with: notes };
}

/**
 * Coloca una progresión (clases de altura) en la 6.ª o la 5.ª cuerda. Cada
 * acorde tiene una sola posición en toda la progresión, y se elige la
 * combinación que menos mueve la mano contando la vuelta al principio: así la
 * progresión cabe en una zona del mástil y el último acorde vuelve al sitio
 * del primero. Empates: sin pasar del traste 9, la tónica en la 6.ª y la zona más grave.
 * Trastes 1-12 (formas móviles, sin cuerdas al aire).
 */
export function placeChords(tuning, root, pcs) {
  const low = tuning.length - 1;
  const seq = pcs.map((p) => mod(p, 12));
  const distinct = [...new Set(seq)];
  const cands = distinct.map((pc) => [low, low - 1].map((s) => ({ s, f: fretOn(tuning, s, pc, 1) })).filter((c) => c.f <= 12));
  let best = null;
  const rec = (i, pick) => {
    if (i < distinct.length) {
      for (const c of cands[i]) rec(i + 1, [...pick, c]);
      return;
    }
    const at = (pc) => pick[distinct.indexOf(pc)];
    let move = 0;
    seq.forEach((pc, k) => { move += Math.abs(at(pc).f - at(seq[(k + 1) % seq.length]).f); });
    const tonicLow = at(seq[0]).s === low ? 0 : 1;
    const height = pick.reduce((a, c) => a + c.f, 0);
    const high = pick.some((c) => c.f > 9) ? 1 : 0;
    const key = [move, high, tonicLow, height];
    const j = best ? key.findIndex((x, m) => x !== best.key[m]) : -1;
    if (!best || (j >= 0 && key[j] < best.key[j])) best = { key, pick };
  };
  rec(0, []);
  return seq.map((pc) => ({ ...best.pick[distinct.indexOf(pc)], pc }));
}

/**
 * Tónica grave para chugs y pedales: una cuerda al aire si suena la tónica
 * (las `open` cuerdas más graves), si no, pisada en la 6.ª con el índice
 * (hasta el traste 7) o en la 5.ª.
 */
export function lowTonic(tuning, root, open = 2) {
  const low = tuning.length - 1;
  const pc = mod(root, 12);
  for (let k = 0; k < open; k += 1) if (mod(tuning[low - k], 12) === pc) return { s: low - k, f: 0 };
  const f6 = fretOn(tuning, low, pc, 0);
  if (f6 <= 7) return { s: low, f: f6 };
  return { s: low - 1, f: fretOn(tuning, low - 1, pc, 0) };
}

/**
 * Pedal para riffs: cuerda al aire en las tres más graves (Mi, La, Re en
 * estándar); si no, pisada en el traste 3 o más (6.ª hasta el 7, si no 5.ª),
 * para que quepan las quintas de la cuerda vecina dos trastes por debajo.
 */
export function riffPedal(tuning, root) {
  const low = tuning.length - 1;
  const pc = mod(root, 12);
  for (let k = 0; k < 3; k += 1) if (mod(tuning[low - k], 12) === pc) return { s: low - k, f: 0 };
  const f6 = fretOn(tuning, low, pc, 3);
  if (f6 <= 7) return { s: low, f: f6 };
  return { s: low - 1, f: fretOn(tuning, low - 1, pc, 3) };
}

/** El acorde más cercano a `ref` en la 6.ª o la 5.ª cuerda (trastes 1-12). */
function chordNear(tuning, pc, ref) {
  const low = tuning.length - 1;
  const cands = [low, low - 1].map((s) => ({ s, f: fretOn(tuning, s, pc, 1) })).filter((c) => c.f <= 12);
  return cands.reduce((a, c) => (Math.abs(c.f - ref.f) < Math.abs(a.f - ref.f) ? c : a));
}

/** Púa por posición en la rejilla: pasos pares abajo, impares arriba (si no venía puesta). */
export function rockPicks(events) {
  let step = 0;
  return events.map((ev) => {
    const out = { ...ev, pick: ev.pick ?? (step % 2 === 0 ? 'D' : 'U') };
    step += ev.dur ?? 1;
    return out;
  });
}

/** Nota sola de la tónica grave (sin `with`). */
const single = (t, extra = {}) => ({ s: t.s, f: t.f, finger: t.f === 0 ? 0 : 1, ...extra });

/** Evento de quinta con su cifrado, duración y articulación. */
const chordEv = (tuning, pos, pc, root, dur, extra = {}) => ({
  ...powerChord(tuning, pos.s, pos.f, { octave: Boolean(extra.octave) }),
  dur,
  chord: chordName(pc, root),
  ...(extra.art ? { art: extra.art } : {}),
});

export const ROCK_DRILLS = [
  /* 1 · Quintas y cambios */
  {
    id: 'rock-power',
    group: 'rock',
    title: 'Quintas: cambios I–IV–V y I–♭VII–IV',
    desc: 'La quinta (power chord) con índice y anular, en la 6.ª y la 5.ª cuerda. Cuatro compases de I–IV–V y cuatro del cambio rockero I–♭VII–IV. Cada acorde va a la cuerda que deja el salto más corto.',
    tip: 'Mueve la mano entera sin cambiar la forma. La yema del índice toca la cuerda de abajo y la apaga: así puedes rasguear sin miedo a las cuerdas que no suenan.',
    tempo: [60, 160],
    variants: ['Blancas', 'Negras', 'Corcheas, todo abajo', 'Negras con octava (1-3-4)'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 4);
      const degs = [0, 5, 7, 0, 0, 10, 5, 0];
      const places = placeChords(tuning, root, degs.map((d) => root + d));
      const dur = [8, 4, 2, 4][v];
      const octave = v === 3;
      return places.flatMap((p) => Array.from({ length: 16 / dur }, (_, i) => {
        const ev = chordEv(tuning, p, p.pc, root, dur, { octave });
        if (i > 0) delete ev.chord;
        return { ...ev, pick: 'D' };
      }));
    },
    picking: 'keep',
    grid: 4,
  },

  /* 2 · Palm mute con acentos de quinta */
  {
    id: 'rock-chug',
    group: 'rock',
    title: 'Palm mute y acentos con quintas',
    desc: 'Chug: la tónica grave silenciada con la palma, y en los acentos levantas la palma y suena la quinta abierta. Primero a corcheas, luego a semicorcheas alternando.',
    tip: 'La palma, en el borde del puente, sin moverla: para el acento sólo la levantas un poco. Muñeca suelta; en semicorcheas la mano no para de subir y bajar.',
    tempo: [70, 180],
    variants: ['Corcheas: acento en 1 y 3', 'Corcheas: acentos 3+3+2', 'Semicorcheas: acento en cada pulso', 'Semicorcheas: acentos 3+3+2'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 4);
      const t = lowTonic(tuning, root);
      const dur = v < 2 ? 2 : 1;
      const accents = [[0, 4], [0, 3, 6], [0, 4, 8, 12], [0, 6, 12]][v];
      const bar = Array.from({ length: 16 / dur }, (_, i) => (accents.includes(i)
        ? { ...chordEv(tuning, t, root, root, dur) }
        : single(t, { dur, art: 'M' })));
      return rockPicks([...bar, ...bar]);
    },
    picking: 'keep',
    grid: 4,
  },

  /* 3 · Galope */
  {
    id: 'rock-gallop',
    group: 'rock',
    title: 'Galope en la tónica grave',
    desc: 'El galope (corchea + dos semicorcheas) y el galope invertido (dos semicorcheas + corchea) silenciados en la tónica, con un cambio a ♭VI o ♭VII al final de cada compás.',
    tip: 'Cuenta «1 - y-a». Toca abajo-abajo-arriba en el galope y abajo-arriba-abajo en el invertido: la mano sigue a semicorcheas aunque no toques todas.',
    tempo: [70, 180],
    variants: ['Galope + quinta en el 4', 'Galope invertido + quinta en el 4', 'Galope también en la quinta', 'Galope e invertido alternados'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 4);
      const t = lowTonic(tuning, root);
      const GAL = [2, 1, 1];
      const INV = [1, 1, 2];
      const changes = [8, 10, 8, 10].map((d) => ({ pc: mod(root + d, 12), pos: chordNear(tuning, mod(root + d, 12), t) }));
      const muted = (durs) => durs.map((dur) => single(t, { dur, art: 'M' }));
      const out = [];
      for (const { pc, pos } of changes) {
        const beats = v === 1 ? [INV, INV, INV] : v === 3 ? [GAL, INV, GAL] : [GAL, GAL, GAL];
        for (const b of beats) out.push(...muted(b));
        if (v === 2) GAL.forEach((dur, i) => { const ev = chordEv(tuning, pos, pc, root, dur); if (i) delete ev.chord; out.push(ev); });
        else out.push(chordEv(tuning, pos, pc, root, 4));
      }
      return rockPicks(out);
    },
    picking: 'keep',
    grid: 4,
  },

  /* 4 · Riffs con pedal */
  {
    id: 'rock-pedal',
    group: 'rock',
    title: 'Riffs con pedal grave',
    desc: 'La tónica grave hace de pedal entre quintas y notas sueltas, como en AC/DC o en el metal. Si la tónica es Mi, La o Re, la pedal es la cuerda al aire; si no, la pisas con el índice.',
    tip: 'La pedal va silenciada y las quintas abiertas: la palma sube y baja con el riff. Con la pedal pisada, las quintas van en la cuerda de al lado, a dos trastes como mucho: la mano casi no se mueve. Si se te escapa la pedal, baja el tempo.',
    tempo: [70, 160],
    variants: ['Corcheas: pedal y quintas', 'Semicorcheas en la pedal, quinta en el «y»', 'Riff de notas sueltas a semicorcheas', 'Corcheas con quintas de octava'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 4);
      const t = riffPedal(tuning, root);
      const iv = tuning[t.s - 1] - tuning[t.s];
      const P = (dur) => single(t, { dur, art: 'M' });
      // Pedal al aire: las quintas suben por la misma cuerda (estilo AC/DC).
      // Pedal pisada: las quintas van en la cuerda vecina, alrededor del índice.
      const C = (deg, dur, octave = false) => {
        let pos = { s: t.s, f: t.f + deg };
        if (t.f > 0 && deg > 0 && t.f + deg - iv >= 1) pos = { s: t.s - 1, f: t.f + deg - iv };
        return chordEv(tuning, pos, root + deg, root, dur, { octave });
      };
      // Notas sueltas en una posición: ♭3 en la cuerda de la pedal; 4, ♭5 y 5 en la siguiente.
      const N = (deg, dur = 1) => {
        if (deg === 0) return P(dur);
        if (deg === 3) return { s: t.s, f: t.f + 3, finger: t.f === 0 ? 3 : 4, dur };
        const f = t.f + deg - iv;
        // Afinaciones con la cuerda grave bajada (Drop D): la nota queda en la misma cuerda.
        if (f < 0) return { s: t.s, f: t.f + deg, finger: Math.min(4, deg - 2), dur };
        return { s: t.s - 1, f, finger: f === 0 ? 0 : t.f === 0 ? Math.min(4, f) : Math.max(1, Math.min(4, f - t.f + 1)), dur };
      };
      let out;
      if (v === 0) {
        out = [P(2), P(2), C(3, 2), P(2), P(2), C(5, 2), P(2), C(3, 2),
          P(2), P(2), C(5, 2), P(2), P(2), C(7, 2), C(5, 2), C(3, 2)];
      } else if (v === 1) {
        const beat = (deg) => [P(1), P(1), C(deg, 2)];
        out = [...beat(3), ...beat(5), ...beat(3), ...beat(0), ...beat(5), ...beat(7), ...beat(5), C(3, 4)];
      } else if (v === 2) {
        out = [0, 0, 3, 0, 0, 5, 0, 6, 0, 0, 5, 0, 0, 3, 0, 0, 0, 0, 3, 0, 0, 5, 0, 6, 0, 0, 7, 0, 6, 0, 5, 0].map((d) => N(d));
      } else {
        out = [P(2), P(2), C(3, 2, true), P(2), C(5, 2, true), P(2), C(3, 2, true), P(2),
          P(2), P(2), C(5, 2, true), P(2), C(7, 2, true), P(2), C(5, 4, true)];
      }
      return rockPicks(out);
    },
    picking: 'keep',
    grid: 4,
  },

  /* 5 · Cortes con la mano izquierda */
  {
    id: 'rock-stops',
    group: 'rock',
    title: 'Quintas largas y golpes cortos',
    desc: 'Quintas que suenan enteras mezcladas con golpes cortos: tras el golpe aflojas la presión de la mano izquierda y el acorde se corta. Progresión I–♭VII–IV–I.',
    tip: 'Para cortar no levantes los dedos: déjalos apoyados sin apretar. El silencio es parte del ritmo; cuenta en voz alta.',
    tempo: [70, 160],
    variants: ['Blanca y dos cortes', 'Cuatro cortes y blanca', 'Síncopa: anticipación en el «y» del 4', 'Síncopa 3+3+2 con cortes'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 4);
      const places = placeChords(tuning, root, [0, 10, 5, 0].map((d) => root + d));
      const out = [];
      places.forEach((p, k) => {
        const next = places[(k + 1) % places.length];
        const L = (dur) => chordEv(tuning, p, p.pc, root, dur);
        const S = (dur = 2) => { const ev = chordEv(tuning, p, p.pc, root, dur, { art: 'M' }); delete ev.chord; return ev; };
        const bar = [
          [L(8), S(), S(), L(4)],
          [S(), S(), S(), S(), L(8)],
          [S(), S(), L(4), S(), S(), S(), chordEv(tuning, next, next.pc, root, 2)],
          [L(6), S(), L(6), S()],
        ][v];
        // Cifrado sólo donde entra el acorde (en la síncopa, en la anticipación).
        bar.forEach((ev, i) => { if (i > 0 && !(v === 2 && i === bar.length - 1)) delete ev.chord; });
        if (v !== 2 || k === 0) bar[0].chord = chordName(p.pc, root);
        out.push(...bar);
      });
      return rockPicks(out);
    },
    picking: 'keep',
    grid: 4,
  },
];
