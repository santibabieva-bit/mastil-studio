/**
 * Cuatríadas y jazz: voicings shell, drop 2 y drop 3 aplicados a progresiones (ii–V–I).
 * Drills con el mismo formato que `drills.js` (ver su cabecera). Puro: se prueba en Node.
 *
 * Orden pedagógico (una dificultad nueva cada vez):
 *   1. Shells (R-3-7): el esqueleto del acorde con el bajo en la 6.ª y la 5.ª.
 *   2. Notas guía: la 3.ª y la 7.ª en notas sueltas; la 7.ª baja a la 3.ª.
 *   3. Drop 2 por inversiones: las cuatro formas de un acorde en un juego.
 *   4. Drop 2 con conducción de voces en el ii–V–I.
 *   5. Drop 3 en el ii–V–I (bajo en 6.ª o 5.ª, con dedos).
 *   6. Comping con ritmo: Charleston, anticipaciones y bossa.
 *
 * Toda la teoría (notas del acorde, voicings, digitación de la mano
 * izquierda, conducción de voces, notas guía) sale de `voicings7.js` y
 * `guide.js`; aquí sólo se elige la progresión, el ritmo y la mano derecha.
 * Rejilla de corcheas (`grid: 2`): 8 pasos por compás de 4/4.
 */

import { mod, pcName } from './music.js';
import { chordSymbol } from './chords.js';
import { shellVoicings, dropVoicings, voiceLead } from './voicings7.js';
import { guideLine } from './guide.js';

/** Índice de variante dentro de una lista de n (da vueltas). */
const vi = (variant, n) => ((Number(variant) || 0) % n + n) % n;

/** Pasos por compás con rejilla de corcheas. */
const BAR = 8;

/* ───────────── Progresiones y cifrado ───────────── */

/** Tonalidades mayores que se escriben con bemoles (D♭, E♭, F, G♭, A♭, B♭). */
const FLAT_MAJOR = new Set([1, 3, 5, 6, 8, 10]);
/** Tonalidades menores que se escriben con bemoles (Cm, Dm, E♭m, Fm, Gm, A♭m, B♭m). */
const FLAT_MINOR = new Set([0, 2, 3, 5, 7, 8, 10]);

/** Acorde de la progresión: grado (semitonos sobre la tónica) y tipo. */
const C = (deg, typeId) => ({ deg, typeId });

const MAJOR_251 = [C(2, 'm7'), C(7, '7'), C(0, 'maj7')];
const minor251 = (tonic = 'm6') => [C(2, 'm7b5'), C(7, '7'), C(0, tonic)];

/** Pasa grados a acordes concretos ({ rootPc, typeId, symbol }) en la tonalidad. */
function realize(prog, root, minor = false) {
  const prefer = (minor ? FLAT_MINOR : FLAT_MAJOR).has(mod(root, 12)) ? 'flat' : 'sharp';
  return prog.map(({ deg, typeId }) => {
    const rootPc = mod(root + deg, 12);
    return { rootPc, typeId, symbol: chordSymbol(pcName(rootPc, prefer), typeId) };
  });
}

/* ───────────── Eventos ───────────── */

const RH = ['i', 'm', 'a'];

/**
 * Evento de acorde a partir de las notas de un voicing (de aguda a grave): la
 * principal es el bajo y `with` el resto, de grave a aguda. Con `fingers`, el
 * pulgar toca el bajo e i-m-a las de arriba; si no, un golpe de púa abajo.
 */
function chordEvent(notes, dur, { fingers = false, chord = null } = {}) {
  const low = [...notes].reverse();
  const [bass, ...upper] = low;
  const ev = {
    s: bass.s,
    f: bass.f,
    finger: bass.finger,
    pick: fingers ? 'p' : 'D',
    dur,
    with: upper.map((n, k) => ({ s: n.s, f: n.f, finger: n.finger, ...(fingers ? { pick: RH[k] } : {}) })),
  };
  if (chord) ev.chord = chord;
  return ev;
}

/** Sólo las voces de arriba (sin el bajo), con i-m-a: el «golpe» de la bossa. */
const upperEvent = (notes, dur) => {
  const low = [...notes].reverse().slice(1);
  const [main, ...rest] = low;
  return {
    s: main.s, f: main.f, finger: main.finger, pick: 'i', dur,
    with: rest.map((n, k) => ({ s: n.s, f: n.f, finger: n.finger, pick: RH[k + 1] })),
  };
};

/** Sólo el bajo, con el pulgar. */
const bassEvent = (notes, dur) => {
  const b = notes[notes.length - 1];
  return { s: b.s, f: b.f, finger: b.finger, pick: 'p', dur };
};

/** Un acorde repetido con un ritmo (lista de duraciones); el cifrado, en el primer golpe. */
function rhythm(voicing, durs, chord, opts = {}) {
  return durs.map((dur, i) => chordEvent(voicing.notes, dur, { ...opts, chord: i === 0 ? chord : null }));
}

/* ───────────── Elección de voicings ───────────── */

const bassFret = (v) => v.notes[v.notes.length - 1].f;


/**
 * Shell con el bajo en la 6.ª (R-7-3 en 6-4-3) o en la 5.ª (R-3-7 en 5-4-3):
 * la pareja clásica del ii–V–I, en la que la 7.ª y la 3.ª quedan en las
 * cuerdas 4 y 3 y pasan de un acorde al siguiente casi sin moverse.
 */
function shellsOn(tuning, chord, bassString) {
  const strings = bassString === 6 ? [2, 3, 5] : [2, 3, 4];
  return shellVoicings({ tuning, rootPc: chord.rootPc, typeId: chord.typeId, minFret: 1, maxFret: 17 })
    .filter((v) => v.strings.join() === strings.join());
}

/** Drop 3 en posición fundamental en un juego ('6-2' o '5-1'): todas sus octavas. */
function drop3Roots(tuning, chord, set) {
  return dropVoicings({ tuning, rootPc: chord.rootPc, typeId: chord.typeId, drop: 3, set, inversion: 0, minFret: 1, maxFret: 17 });
}

/**
 * Voicings alternando el bajo entre la 6.ª y la 5.ª cuerda (shell o drop 3
 * en fundamental). Prueba todas las combinaciones (todas las octavas de cada
 * acorde) y se queda con la que menos mueve el bajo en total: así todo el
 * ii–V–I cae en una zona del mástil. En empate, la más cercana al traste 6.
 * `listFor(tuning, chord, on6)` da los candidatos de cada acorde.
 */
function alternating(tuning, chords, firstOn6, listFor) {
  const layers = chords.map((c, i) => listFor(tuning, c, (i % 2 === 0) === firstOn6));
  let best = null;
  const walk = (i, path, cost) => {
    if (best && cost > best.cost + 1e-9) return;
    if (i === layers.length) {
      const total = cost + 0.01 * Math.abs(bassFret(path[0]) - 6);
      if (!best || total < best.cost - 1e-9) best = { cost: total, path: [...path] };
      return;
    }
    for (const v of layers[i]) {
      const step = i === 0 ? 0 : Math.abs(bassFret(v) - bassFret(path[i - 1]));
      path.push(v);
      walk(i + 1, path, cost + step);
      path.pop();
    }
  };
  walk(0, [], 0);
  return best.path;
}

const midiOf = (tuning, n) => tuning[n.s] + n.f;

/** Lo máximo que se mueve una voz (en semitonos) entre voicings consecutivos del mismo juego. */
export function maxVoiceStep(voicings) {
  let max = 0;
  for (let i = 1; i < voicings.length; i += 1) {
    const a = voicings[i - 1].notes;
    const b = voicings[i].notes;
    a.forEach((n, k) => { max = Math.max(max, Math.abs(n.midi - b[k].midi)); });
  }
  return max;
}

/**
 * `voiceLead` en un juego fijo de drop 2, pero exigiendo que ninguna voz se
 * mueva más de un tono: si cerca de la zona pedida la forma vecina no cabe
 * (haría falta una cuerda al aire o pasar del traste 15), corre la zona de
 * salida un traste cada vez hasta encontrar un enlace limpio.
 */
function smoothLead(chords, { tuning, set, start }) {
  let fallback = null;
  for (const shift of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6, 7]) {
    const win = [start[0] + shift, start[1] + shift];
    if (win[0] < 1) continue;
    const vs = voiceLead(chords, { tuning, kind: 'drop2', set, start: win });
    if (vs.some((v) => !v)) continue;
    fallback = fallback ?? vs;
    if (maxVoiceStep(vs) <= 2) return vs;
  }
  return fallback;
}

/* ───────────── Línea de notas guía ───────────── */

/**
 * Pone una lista de alturas (MIDI) en una sola posición de la mano (un dedo
 * por traste, cuerdas 1.ª a 5.ª). La posición son 4 trastes (índice en P,
 * meñique en P+3); si no basta, se admite UN estiramiento, sólo hacia un
 * lado (índice a P-1 o meñique a P+4): nunca más de 5 trastes. Cada altura
 * tiene un único sitio dentro de la posición, así la misma nota se toca
 * siempre igual. Busca la posición más cercana a los trastes 5-7, y antes
 * sin estiramiento que con él.
 */
function placeInPosition(tuning, midis) {
  const order = [5, 6, 4, 7, 3, 8, 2, 9, 10, 1, 11, 12];
  const strings = Math.min(5, tuning.length);
  const windows = [];
  for (const P of order) windows.push({ P, lo: P, hi: P + 3 });
  for (const P of order) windows.push({ P, lo: P - 1, hi: P + 3 }, { P, lo: P, hi: P + 4 });
  for (const { P, lo, hi } of windows) {
    if (lo < 1) continue;
    const spot = new Map();
    let ok = true;
    for (const m of new Set(midis)) {
      // Dentro de la posición sin estirar, primero; la cuerda más aguda en empate.
      let best = null;
      for (let s = 0; s < strings; s += 1) {
        const f = m - tuning[s];
        if (f < lo || f > hi || f > 19) continue;
        const stretch = f < P || f > P + 3 ? 1 : 0;
        if (!best || stretch < best.stretch) best = { s, f, stretch };
      }
      if (!best) { ok = false; break; }
      spot.set(m, { s: best.s, f: best.f, finger: best.f < P ? 1 : best.f > P + 3 ? 4 : best.f - P + 1 });
    }
    if (ok) return midis.map((m) => ({ ...spot.get(m) }));
  }
  return null;
}

/**
 * Melodía de notas guía: para cada tramo (lista de acordes con su duración)
 * calcula la línea con `guideLine` (empezando en la 3.ª o en la 7.ª) y la
 * encadena por el camino más corto. Devuelve los eventos ya colocados.
 */
function guideMelody(tuning, sections) {
  const notes = [];
  let anchor = null; // primera nota de la melodía: los tramos siguientes arrancan cerca
  for (const { chords, durs, start } of sections) {
    const line = guideLine(chords, { start });
    let prev = null;
    line.forEach((g, i) => {
      let m;
      if (prev == null) {
        const ref = anchor ?? 64; // alrededor de Mi4: registro medio, cuerdas 1-3
        m = ref + ((mod(g.pc - ref + 6, 12)) - 6);
        anchor = anchor ?? m;
      } else {
        let d = mod(g.pc - prev, 12);
        if (d > 6) d -= 12;
        m = prev + d;
      }
      prev = m;
      // Cifrado sólo donde cambia el acorde.
      const last = notes[notes.length - 1];
      const chord = chords[i].symbol;
      notes.push({ midi: m, dur: durs[i], chord: last && last.chordName === chord ? null : chord, chordName: chord, role: g.role });
    });
  }
  const placed = placeInPosition(tuning, notes.map((n) => n.midi));
  return notes.map((n, i) => {
    const ev = { ...placed[i], pick: 'D', dur: n.dur };
    if (n.chord) ev.chord = n.chord;
    return ev;
  });
}

/* ───────────── Drop 2 por inversiones ───────────── */

/**
 * Las cuatro inversiones de un acorde en drop 2, subiendo por el mástil en
 * un juego de cuerdas. Empieza en la inversión `inv0` lo más cerca posible
 * del traste `near` y cada forma siguiente es la próxima inversión con el
 * bajo más agudo.
 */
function inversionsUp(tuning, rootPc, typeId, set, { inv0 = null, near = 1 } = {}) {
  const all = dropVoicings({ tuning, rootPc, typeId, drop: 2, set, minFret: 1, maxFret: 19 });
  const bassMidi = (v) => midiOf(tuning, v.notes[v.notes.length - 1]);
  const chain = (first) => {
    const out = [first];
    for (let k = 1; k < 4; k += 1) {
      const pm = bassMidi(out[k - 1]);
      const inv = (first.inversion + k) % 4;
      const next = all.filter((v) => v.inversion === inv && bassMidi(v) > pm).sort((a, b) => bassMidi(a) - bassMidi(b))[0];
      if (!next) return null;
      out.push(next);
    }
    return out;
  };
  // Primero, la misma inversión en el mismo sitio que el acorde anterior (así
  // sólo cambia una nota); si esa forma no existe tan abajo, la más grave que haya.
  const same = inv0 == null ? [] : all
    .filter((v) => v.inversion === inv0 && Math.abs(bassFret(v) - near) <= 2)
    .sort((a, b) => Math.abs(bassFret(a) - near) - Math.abs(bassFret(b) - near));
  for (const first of [...same, ...all]) {
    const out = chain(first);
    if (out) return out;
  }
  throw new Error(`Sin inversiones drop 2 para ${typeId} en ${set}`);
}

/* ───────────── Drills ───────────── */

export const JAZZ_DRILLS = [
  /* 1 · Shells */
  {
    id: 'jazz-shells',
    group: 'jazz',
    backdrop: 'notes',
    title: 'Shells en el ii–V–I',
    desc: 'Nivel 1. El acorde reducido a lo esencial: fundamental, 3.ª y 7.ª. El bajo salta de la 6.ª a la 5.ª cuerda y vuelve, y la mano casi no se mueve: la 7.ª de un acorde baja un traste y es la 3.ª del siguiente. Superado cuando haces el ciclo cuatro veces seguidas a 100 bpm sin parar ni mirar el mástil en los cambios.',
    tip: 'Apaga la cuerda que no suena con la yema del dedo del bajo. Antes de cambiar, fíjate en qué dedo se queda quieto o baja sólo un traste: ese es tu ancla.',
    tempo: [60, 140],
    variants: [
      'Mayor: ii en la 6.ª (6.ª → 5.ª → 6.ª), blancas',
      'Mayor: ii en la 5.ª (5.ª → 6.ª → 5.ª), blancas',
      'Mayor: las dos formas seguidas, redondas',
      'Menor: iiø–V7–im6, ii en la 6.ª',
      'Menor: iiø–V7–im7, ii en la 5.ª',
    ],
    build: ({ tuning, root = 0, variant = 0 }) => {
      const v = vi(variant, 5);
      const minor = v >= 3;
      const chords = realize(minor ? minor251(v === 3 ? 'm6' : 'm7') : MAJOR_251, root, minor);
      const pickShell = (t, c, on6) => shellsOn(t, c, on6 ? 6 : 5);
      const opts = { fingers: true };
      if (v === 2) {
        // Ocho compases: ii–V–I–I con el ii en la 6.ª y luego con el ii en la 5.ª.
        // Las dos vueltas se eligen juntas (6-5-6-5-6-5) para que la segunda
        // empiece cerca de donde acaba la primera.
        const vs = alternating(tuning, [...chords, ...chords], true, pickShell);
        return [0, 3].flatMap((k) => [
          ...rhythm(vs[k], [8], chords[0].symbol, opts),
          ...rhythm(vs[k + 1], [8], chords[1].symbol, opts),
          ...rhythm(vs[k + 2], [8, 8], chords[2].symbol, opts),
        ]);
      }
      const vs = alternating(tuning, chords, v !== 1 && v !== 4, pickShell);
      return [
        ...rhythm(vs[0], [4, 4], chords[0].symbol, opts),
        ...rhythm(vs[1], [4, 4], chords[1].symbol, opts),
        ...rhythm(vs[2], [4, 4, 4, 4], chords[2].symbol, opts),
      ];
    },
    picking: 'keep',
    grid: 2,
  },

  /* 2 · Notas guía */
  {
    id: 'jazz-guide',
    group: 'jazz',
    backdrop: 'notes',
    title: 'Línea de notas guía (3.ª y 7.ª)',
    desc: 'Nivel 1. Sólo la 3.ª o la 7.ª de cada acorde, en notas largas y en una posición. Cada nota va a la más cercana del acorde siguiente: la 7.ª baja medio tono y se convierte en la 3.ª. Superado cuando cantas la línea mientras la tocas y puedes decir en cada nota si es 3.ª o 7.ª.',
    tip: 'Toca la línea con un acompañamiento de fondo o grabando los acordes: verás que dos notas bastan para que se oiga toda la armonía.',
    tempo: [60, 160],
    variants: [
      'ii–V–I mayor: línea desde la 3.ª y desde la 7.ª',
      'ii–V–i menor: línea desde la 3.ª y desde la 7.ª',
      'Ciclo de quintas (ii–V–I–IV–viiø–III7–vi)',
      'Blues de jazz (12 compases)',
    ],
    build: ({ tuning, root = 0, variant = 0 }) => {
      const v = vi(variant, 4);
      if (v <= 1) {
        // ii y V en un compás (blancas), I dos blancas: dos veces, desde la 3.ª y desde la 7.ª.
        const chords = realize(v === 0 ? MAJOR_251 : minor251('m7'), root, v === 1);
        const four = [chords[0], chords[1], chords[2], chords[2]];
        return guideMelody(tuning, ['third', 'seventh'].map((start) => ({ chords: four, durs: [4, 4, 4, 4], start })));
      }
      if (v === 2) {
        const chords = realize([C(2, 'm7'), C(7, '7'), C(0, 'maj7'), C(5, 'maj7'), C(11, 'm7b5'), C(4, '7'), C(9, 'm6'), C(9, 'm6')], root);
        return guideMelody(tuning, ['third', 'seventh'].map((start) => ({ chords, durs: chords.map(() => 4), start })));
      }
      // Blues de jazz: | I7 | IV7 | I7 | v7 I7 | IV7 | ♯iv°7 | I7 | VI7 | ii7 | V7 | I7 VI7 | ii7 V7 |
      const bars = [
        [C(0, '7')], [C(5, '7')], [C(0, '7')], [C(7, 'm7'), C(0, '7')],
        [C(5, '7')], [C(6, 'dim7')], [C(0, '7')], [C(9, '7')],
        [C(2, 'm7')], [C(7, '7')], [C(0, '7'), C(9, '7')], [C(2, 'm7'), C(7, '7')],
      ];
      const chords = realize(bars.flat(), root);
      const durs = bars.flatMap((b) => b.map(() => BAR / b.length));
      return guideMelody(tuning, [{ chords, durs, start: 'third' }]);
    },
    picking: 'keep',
    grid: 2,
  },

  /* 3 · Drop 2 por inversiones */
  {
    id: 'jazz-drop2-inv',
    group: 'jazz',
    backdrop: 'notes',
    title: 'Drop 2: las cuatro inversiones',
    desc: 'Nivel 2. Un acorde sube por sus cuatro inversiones en un juego de cuatro cuerdas: maj7, luego 7, m7 y m7♭5 sobre la misma fundamental. Entre un acorde y el siguiente sólo cambia una nota. Superado cuando dices el nombre de la nota del bajo (R, 3, 5 o 7) de cada forma antes de tocarla, a 80 bpm.',
    tip: 'Aprende dónde está la fundamental en cada forma: es la referencia para llevarla a cualquier tonalidad. Pasa de maj7 a 7 bajando sólo la 7.ª un traste.',
    tempo: [50, 110],
    variants: ['Juego 2-5 (cuerdas 5-4-3-2)', 'Juego 1-4 (cuerdas 4-3-2-1)', 'Juego 3-6 (cuerdas 6-5-4-3)'],
    build: ({ tuning, root = 0, variant = 0 }) => {
      const set = ['2-5', '1-4', '3-6'][vi(variant, 3)];
      const types = ['maj7', '7', 'm7', 'm7b5'];
      const chords = realize(types.map((t) => C(0, t)), root);
      let first = null;
      return chords.flatMap((c) => {
        const vs = inversionsUp(tuning, c.rootPc, c.typeId, set, first ? { inv0: first.inversion, near: bassFret(first) } : {});
        first = first ?? vs[0];
        return vs.flatMap((v, i) => rhythm(v, [4], i === 0 ? c.symbol : null));
      });
    },
    picking: 'keep',
    grid: 2,
  },

  /* 4 · Drop 2 con conducción de voces */
  {
    id: 'jazz-drop2-251',
    group: 'jazz',
    backdrop: 'notes',
    title: 'Drop 2 en el ii–V–I: conducción de voces',
    desc: 'Nivel 3. El ii–V–I en un solo juego de cuerdas, eligiendo en cada acorde la inversión que está más cerca: ninguna voz se mueve más de un tono. Superado cuando enlazas los tres acordes sin cortar el sonido entre ellos y empiezas desde la zona grave y desde la aguda.',
    tip: 'Mira qué notas se quedan quietas: no levantes esos dedos. Las que se mueven bajan medio tono o un tono; nunca saltes de posición.',
    tempo: [60, 160],
    variants: [
      'Juego 2-5, empezando abajo (trastes 2-5)',
      'Juego 2-5, empezando arriba (trastes 9-12)',
      'Juego 1-4 (cuerdas agudas)',
      'Juego 3-6 (cuerdas graves)',
      'Menor: iiø–V7–im6, juego 2-5',
    ],
    build: ({ tuning, root = 0, variant = 0 }) => {
      const v = vi(variant, 5);
      const minor = v === 4;
      const chords = realize(minor ? minor251('m6') : MAJOR_251, root, minor);
      const set = ['2-5', '2-5', '1-4', '3-6', '2-5'][v];
      const start = [[2, 5], [9, 12], [5, 8], [5, 8], [5, 8]][v];
      const vs = smoothLead(chords, { tuning, set, start });
      return [
        ...rhythm(vs[0], [4, 4], chords[0].symbol),
        ...rhythm(vs[1], [4, 4], chords[1].symbol),
        ...rhythm(vs[2], [4, 4, 4, 4], chords[2].symbol),
      ];
    },
    picking: 'keep',
    grid: 2,
  },

  /* 5 · Drop 3 */
  {
    id: 'jazz-drop3-251',
    group: 'jazz',
    backdrop: 'notes',
    title: 'Drop 3 en el ii–V–I',
    desc: 'Nivel 3. Los acordes «de big band»: el bajo en la 6.ª o la 5.ª, una cuerda apagada y tres notas arriba. Primero en fundamental, alternando cuerda del bajo; luego con inversiones para mover lo mínimo. Superado cuando la cuerda saltada no suena nunca y las cuatro notas salen a la vez.',
    tip: 'Toca con los dedos: pulgar en el bajo e i-m-a arriba. La cuerda que se salta la apaga la yema del dedo del bajo, apoyada sin apretar.',
    tempo: [60, 140],
    variants: [
      'Fundamental: ii en la 6.ª (6-2 → 5-1 → 6-2)',
      'Fundamental: ii en la 5.ª (5-1 → 6-2 → 5-1)',
      'Con inversiones: mínimo movimiento',
      'Menor: iiø–V7–im6, ii en la 6.ª',
    ],
    build: ({ tuning, root = 0, variant = 0 }) => {
      const v = vi(variant, 4);
      const minor = v === 3;
      const chords = realize(minor ? minor251('m6') : MAJOR_251, root, minor);
      const vs = v === 2
        ? voiceLead(chords, { tuning, kind: 'drop3', start: [5, 8] })
        : alternating(tuning, chords, v !== 1, (t, c, on6) => drop3Roots(t, c, on6 ? '6-2' : '5-1'));
      const opts = { fingers: true };
      return [
        ...rhythm(vs[0], [4, 4], chords[0].symbol, opts),
        ...rhythm(vs[1], [4, 4], chords[1].symbol, opts),
        ...rhythm(vs[2], [4, 4, 4, 4], chords[2].symbol, opts),
      ];
    },
    picking: 'keep',
    grid: 2,
  },

  /* 6 · Comping con ritmo */
  {
    id: 'jazz-comping',
    group: 'jazz',
    backdrop: 'notes',
    title: 'Comping: Charleston, anticipación y bossa',
    desc: 'Nivel 4. El ii–V–I con ritmo de verdad. Charleston: negra con puntillo y corchea en el «y» del 2. Anticipación: el acorde siguiente entra en el «y» del 4. Bossa: pulgar en el bajo y dedos arriba. Superado cuando lo tocas con el metrónomo en el 2 y el 4 sin perder el sitio.',
    tip: 'Los golpes cortos los cortas aflojando la mano izquierda, sin levantar los dedos. Cuando lo domines, toca con un metrónomo que marque sólo el 2 y el 4, como el charles de un batería.',
    tempo: [70, 180],
    variants: [
      'Charleston (drop 2, juego 2-5)',
      'Charleston con anticipación en el «y» del 4',
      'Bossa sencilla (drop 3, pulgar y dedos)',
      'Bossa en menor: iiø–V7–im6',
    ],
    build: ({ tuning, root = 0, variant = 0 }) => {
      const v = vi(variant, 4);
      if (v >= 2) {
        const minor = v === 3;
        const chords = realize(minor ? minor251('m6') : MAJOR_251, root, minor);
        const vs = voiceLead(chords, { tuning, kind: 'drop3', start: [5, 8] });
        // Un compás de bossa: todo en el 1, arriba en el «y» del 2, bajo en el 3, arriba en el «y» del 3.
        const bar = (vc, chord) => [
          chordEvent(vc.notes, 3, { fingers: true, chord }),
          upperEvent(vc.notes, 1),
          bassEvent(vc.notes, 1),
          upperEvent(vc.notes, 3),
        ];
        return [...bar(vs[0], chords[0].symbol), ...bar(vs[1], chords[1].symbol), ...bar(vs[2], chords[2].symbol), ...bar(vs[2], null)];
      }
      const chords = realize(MAJOR_251, root);
      const vs = smoothLead(chords, { tuning, set: '2-5', start: [5, 8] });
      const [ii, V, I] = vs;
      const [sii, sV, sI] = chords.map((c) => c.symbol);
      if (v === 0) {
        // Charleston en el 1 y en el 3: 3 + 1 corcheas, dos veces por compás.
        return [
          ...rhythm(ii, [3, 1, 3, 1], sii),
          ...rhythm(V, [3, 1, 3, 1], sV),
          ...rhythm(I, [3, 1, 3, 1], sI),
          ...rhythm(I, [3, 1, 3, 1], null),
        ];
      }
      // Charleston (1 y «y» del 2) y el acorde siguiente anticipado en el «y» del 4.
      // El cifrado va donde entra el acorde: en la anticipación.
      return [
        ...rhythm(ii, [3, 4], sii), ...rhythm(V, [1], sV),
        ...rhythm(V, [3, 4], null), ...rhythm(I, [1], sI),
        ...rhythm(I, [8], null),
        ...rhythm(I, [3, 4], null), ...rhythm(ii, [1], sii),
      ];
    },
    picking: 'keep',
    grid: 2,
  },
];
