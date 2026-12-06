#!/usr/bin/env node
/**
 * Conversor de Power Tab 1.7 (.ptb) a Guitar Pro 7 (.gp) para el Mástil Lab.
 *
 *   node scripts/ptb2gp.mjs entrada.ptb salida.gp
 *
 * `parsePtb` lee el archivo binario (serialización MFC de Power Tab Editor 1.7:
 * cabecera, partitura de guitarra y de bajo, sistemas, pentagramas, posiciones y
 * notas). `ptbToScore` lo pasa al modelo de alphaTab y `ptbToGp` lo exporta con el
 * exportador de Guitar Pro de alphaTab. Lo que no se sabe traducir se anota en
 * `warnings` (p. ej. saltos D.C./D.S., palanca, trinos).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let alphaTab = null;
async function loadAlphaTab() {
  alphaTab ??= await import(pathToFileURL(join(ROOT, 'lab', 'vendor', 'alphatab', 'alphaTab.core.min.mjs')).href);
  return alphaTab;
}

/* ───────────── Lectura binaria ───────────── */

let decoder;
try { decoder = new TextDecoder('windows-1252'); } catch { decoder = new TextDecoder('latin1'); }

class Reader {
  constructor(bytes) {
    this.b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.v = new DataView(this.b.buffer, this.b.byteOffset, this.b.byteLength);
    this.p = 0;
  }

  need(n) {
    if (this.p + n > this.b.length) throw new Error(`archivo .ptb truncado (byte ${this.p})`);
  }

  u8() { this.need(1); return this.b[this.p++]; }
  u16() { this.need(2); const x = this.v.getUint16(this.p, true); this.p += 2; return x; }
  u32() { this.need(4); const x = this.v.getUint32(this.p, true); this.p += 4; return x; }
  skip(n) { this.need(n); this.p += n; }

  /** Cadena MFC: longitud en 1 byte (0xFF → 2 bytes, 0xFFFF → 4 bytes) y texto ANSI. */
  str() {
    let n = this.u8();
    if (n === 0xff) {
      n = this.u16();
      if (n === 0xffff) n = this.u32();
    }
    this.need(n);
    const text = decoder.decode(this.b.subarray(this.p, this.p + n));
    this.p += n;
    return text;
  }

  /** Lista de objetos MFC: cuenta, etiqueta de clase (nueva: esquema + nombre) y una etiqueta entre objetos. */
  list(readItem) {
    let n = this.u16();
    if (n === 0xffff) n = this.u32();
    const out = [];
    if (!n) return out;
    const tag = this.u16();
    if (tag === 0xffff) {
      const schema = this.u16();
      if (schema !== 1) throw new Error(`esquema MFC desconocido (${schema})`);
      this.skip(this.u16());
    }
    for (let i = 0; i < n; i++) {
      if (i > 0) this.u16();
      out.push(readItem());
    }
    return out;
  }

  /** Lista corta de enteros de 32 bits (símbolos complejos). */
  smallList() {
    const n = this.u8();
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.u32());
    return out;
  }
}

function readSongHeader(r) {
  const info = { kind: r.u8() };
  if (info.kind === 0) {
    r.u8(); // tipo de contenido
    info.title = r.str();
    info.artist = r.str();
    const release = r.u8();
    if (release === 0) { r.u8(); info.album = r.str(); info.year = r.u16(); r.u8(); }
    else if (release === 1) { info.album = r.str(); r.u8(); }
    else if (release === 2) { info.album = r.str(); r.u16(); r.u16(); info.year = r.u16(); }
    if (r.u8() === 0) { info.composer = r.str(); info.lyricist = r.str(); }
    info.arranger = r.str();
    info.guitarTranscriber = r.str();
    info.bassTranscriber = r.str();
    info.copyright = r.str();
    info.lyrics = r.str();
    info.guitarNotes = r.str();
    info.bassNotes = r.str();
  } else if (info.kind === 1) {
    info.title = r.str();
    info.subtitle = r.str();
    r.u16(); // estilo
    r.u8(); // nivel
    info.composer = r.str();
    info.notes = r.str();
    info.copyright = r.str();
  } else {
    throw new Error(`tipo de archivo Power Tab desconocido (${info.kind})`);
  }
  return info;
}

function readGuitar(r) {
  const g = { number: r.u8(), name: r.str(), program: r.u8(), volume: r.u8(), pan: r.u8() };
  r.skip(4); // reverb, chorus, trémolo, phaser
  g.capo = r.u8();
  g.tuningName = r.str();
  r.u8(); // desplazamiento de notación y sostenidos/bemoles
  const n = r.u8();
  g.tuning = Array.from({ length: n }, () => r.u8()); // MIDI, de la cuerda más aguda a la más grave
  return g;
}

function readChordDiagram(r) {
  r.skip(7); // nombre (tónica, fórmula, modificaciones, extensiones) y traste superior
  r.skip(r.u8());
}

function readFloatingText(r) {
  r.str();
  r.skip(16 + 1); // rectángulo y alineación
  r.str(); // fuente
  r.skip(4 + 4 + 3 + 4);
}

const readSystemSymbol = (r) => ({ system: r.u16(), position: r.u8() });

function readTempoMarker(r) {
  const t = readSystemSymbol(r);
  t.bpm = r.u16();
  t.flags = r.u16();
  t.text = r.str();
  return t;
}

function readBarline(r) {
  const bar = { position: r.u8(), data: r.u8(), key: r.u8(), time: r.u32() };
  r.u8(); // pulsos
  r.u8(); // letra de ensayo
  bar.rehearsal = r.str();
  return bar;
}

function readNote(r) {
  return { stringData: r.u8(), flags: r.u16(), complex: r.smallList() };
}

function readPosition(r) {
  return { position: r.u8(), beaming: r.u16(), data: r.u32(), complex: r.smallList(), notes: r.list(() => readNote(r)) };
}

function readStaff(r) {
  r.skip(5); // clave, tipo de tab y alturas
  return { voices: [r.list(() => readPosition(r)), r.list(() => readPosition(r))] };
}

function readSystem(r) {
  r.skip(16); // rectángulo
  const endBar = r.u8();
  r.skip(4); // espaciados
  const startBar = readBarline(r);
  const directions = r.list(() => {
    const position = r.u8();
    const symbols = Array.from({ length: r.u8() }, () => r.u16());
    return { position, symbols };
  });
  const chordTexts = r.list(() => r.skip(7));
  const rhythmSlashes = r.list(() => { r.skip(6); return 1; });
  const staves = r.list(() => readStaff(r));
  const barlines = r.list(() => readBarline(r));
  return { endBar, startBar, directions, chordTexts: chordTexts.length, rhythmSlashes: rhythmSlashes.length, staves, barlines };
}

function readScore(r) {
  return {
    guitars: r.list(() => readGuitar(r)),
    chordDiagrams: r.list(() => readChordDiagram(r)).length,
    floatingTexts: r.list(() => readFloatingText(r)).length,
    guitarIns: r.list(() => ({ system: r.u16(), staff: r.u8(), position: r.u8(), data: r.u16() })),
    tempos: r.list(() => readTempoMarker(r)),
    dynamics: r.list(() => { r.skip(6); return 1; }).length,
    endings: r.list(() => { const e = readSystemSymbol(r); e.data = r.u32(); return e; }),
    systems: r.list(() => readSystem(r)),
  };
}

/** Lee un .ptb (bytes) y devuelve su estructura. Lanza si no es Power Tab 1.7. */
export function parsePtb(bytes) {
  const r = new Reader(bytes);
  r.need(6);
  const magic = String.fromCharCode(...r.b.subarray(0, 4));
  r.p = 4;
  if (magic !== 'ptab') throw new Error('no es un archivo Power Tab (falta la firma «ptab»)');
  const version = r.u16();
  if (version !== 4) throw new Error(`versión de Power Tab no soportada (${version}); ábrelo y guárdalo con Power Tab 1.7`);
  const info = readSongHeader(r);
  const guitar = readScore(r);
  const bass = readScore(r);
  return { version, info, guitar, bass };
}

/* ───────────── Paso al modelo de alphaTab ───────────── */

const DURATIONS = new Set([1, 2, 4, 8, 16, 32, 64]);

const timeSig = (data) => {
  const meter = data >>> 24;
  return { num: (meter >>> 3) + 1, den: 2 ** (meter & 7) };
};

const keySig = (key) => {
  const acc = key & 0x0f;
  return { acc: acc <= 7 ? acc : -(acc - 7), minor: (key & 0x40) !== 0 };
};

const barType = (data) => data >>> 5;
const repeatCount = (data) => (barType(data) === 4 ? Math.max(2, data & 0x1f) : 0);

/** Corta cada sistema en compases según sus barras. */
export function scoreMeasures(score) {
  const measures = [];
  let ts = { num: 4, den: 4 };
  let key = { acc: 0, minor: false };
  let pendingRepeatStart = false;
  score.systems.forEach((system, si) => {
    const bars = [...system.barlines].sort((a, b) => a.position - b.position);
    for (let k = 0; k <= bars.length; k++) {
      const open = k === 0 ? system.startBar : bars[k - 1];
      const closeData = k < bars.length ? bars[k].data : system.endBar;
      const from = k === 0 ? -1 : bars[k - 1].position;
      const to = k < bars.length ? bars[k].position : 256;
      const inside = (p) => p.position >= from && p.position < to;
      const parsed = timeSig(open.time);
      if (open.time !== 0) ts = parsed;
      key = keySig(open.key);
      const staves = system.staves.map((st) => st.voices.map((v) => v.filter(inside).sort((a, b) => a.position - b.position)));
      const empty = staves.every((voices) => voices.every((v) => v.length === 0));
      const repeatStart = pendingRepeatStart || barType(open.data) === 3;
      if (empty && k === bars.length && k > 0) {
        // Hueco tras la última barra del sistema: no es un compás, pero su repetición cierra el anterior.
        const count = repeatCount(closeData);
        if (count && measures.length) measures[measures.length - 1].repeatCount ||= count;
        pendingRepeatStart = repeatStart;
        continue;
      }
      pendingRepeatStart = false;
      const symbols = (list) => list.filter((s) => s.system === si && s.position >= from && s.position < to);
      const multiRest = staves.flat(2).reduce((n, p) => {
        const j = p.complex.find((c) => c >>> 24 === 0x6a);
        return j ? Math.max(n, j & 0xffff) : n;
      }, 0);
      const measure = {
        system: si, ts: { ...ts }, key, repeatStart, repeatCount: repeatCount(closeData),
        staves, tempos: symbols(score.tempos), endings: symbols(score.endings),
        guitarIns: symbols(score.guitarIns), directions: system.directions.filter((d) => d.position >= from && d.position < to),
      };
      if (multiRest > 1) {
        for (let i = 0; i < multiRest; i++) {
          measures.push({ ...measure, staves: measure.staves.map((voices) => voices.map(() => [])), repeatStart: i === 0 && repeatStart, repeatCount: i === multiRest - 1 ? measure.repeatCount : 0, tempos: i === 0 ? measure.tempos : [], endings: i === 0 ? measure.endings : [] });
        }
      } else {
        measures.push(measure);
      }
    }
  });
  return measures;
}

/** Guitarra de cada pentagrama: la del primer «Guitar In» que lo nombra; si no, la del mismo número. */
function staffGuitars(score, staffCount, warnings) {
  const out = [];
  for (let s = 0; s < staffCount; s++) {
    const ins = score.guitarIns.filter((g) => g.staff === s).sort((a, b) => a.system - b.system || a.position - b.position);
    const pick = (g) => { const bits = g.data >>> 8; for (let i = 0; i < 8; i++) if (bits & (1 << i)) return score.guitars[i]; return null; };
    const chosen = ins.map(pick).filter(Boolean);
    const guitar = chosen[0] ?? score.guitars[s] ?? score.guitars[0] ?? null;
    if (chosen.some((g) => g.tuning.join() !== guitar?.tuning.join())) warnings.add(`el pentagrama ${s + 1} cambia de guitarra con otra afinación a mitad de pieza; se usa la primera`);
    out.push(guitar);
  }
  return out;
}

function bendPoints(value) {
  const type = (value >>> 20) & 0xf;
  const up = (value >>> 4) & 0xf;
  const rel = value & 0xf;
  switch (type) {
    case 1: return [[0, 0], [15, up], [30, up], [45, rel], [60, rel]];
    case 3: case 5: return [[0, up], [60, up]];
    case 4: return [[0, up], [30, up], [60, rel]];
    case 6: case 7: return [[0, up], [60, rel]];
    default: return [[0, 0], [30, up], [60, up]];
  }
}

function buildBeat(at, pos, strings, warnings) {
  const m = at.model;
  const beat = new m.Beat();
  const d = pos.data;
  const dur = d >>> 24;
  if (DURATIONS.has(dur)) beat.duration = dur;
  else { beat.duration = m.Duration.Quarter; warnings.add(`duración desconocida (${dur}); se usa negra`); }
  beat.dots = d & 0x01 ? 1 : d & 0x02 ? 2 : 0;
  const played = ((pos.beaming & 0x78) >>> 3) + 1;
  const over = (pos.beaming & 0x07) + 1;
  if (played > 1 && over > 1) { beat.tupletNumerator = played; beat.tupletDenominator = over; }
  if (d & 0x20) beat.brushType = m.BrushType.ArpeggioUp;
  else if (d & 0x40) beat.brushType = m.BrushType.ArpeggioDown;
  if (d & 0x80) beat.pickStroke = m.PickStroke.Up;
  else if (d & 0x100) beat.pickStroke = m.PickStroke.Down;
  if (d & 0x4000) beat.tap = true;
  if (d & 0x10000) beat.graceType = m.GraceType.BeforeBeat;
  if (d & 0x1000) warnings.add('trémolo de púa no convertido');
  if (d & 0x100000) warnings.add('calderones no convertidos');
  for (const c of pos.complex) {
    const t = c >>> 24;
    if (t === 0x61) warnings.add('volume swell no convertido');
    if (t === 0x63) warnings.add('palanca de trémolo no convertida');
  }
  const rest = (d & 0x04) !== 0;
  if (!rest) {
    for (const pn of pos.notes) {
      const ptString = pn.stringData >>> 5;
      if (ptString >= strings) { warnings.add('notas en cuerdas que la guitarra no tiene; se quitan'); continue; }
      const note = new m.Note();
      note.string = strings - ptString; // alphaTab: 1 = cuerda más grave
      note.fret = pn.stringData & 0x1f;
      const f = pn.flags;
      if (f & 0x01) note.isTieDestination = true;
      if (f & 0x02) note.isDead = true;
      if (f & 0x18) note.isHammerPullOrigin = true;
      if (f & 0x40) note.harmonicType = m.HarmonicType.Natural;
      if (f & 0x80) note.isGhost = true;
      if (f & 0xf00) warnings.add('indicaciones de octava (8va/15ma) no convertidas');
      if (d & 0x08) note.vibrato = m.VibratoType.Slight;
      if (d & 0x10) note.vibrato = m.VibratoType.Wide;
      if (d & 0x200) note.isStaccato = true;
      if (d & 0x400) note.accentuated = m.AccentuationType.Normal;
      if (d & 0x800) note.accentuated = m.AccentuationType.Heavy;
      if (d & 0x2000) note.isPalmMute = true;
      if (d & 0x80000) note.isLetRing = true;
      for (const c of pn.complex) {
        const t = c >>> 24;
        if (t === 0x64) {
          const into = (c >>> 16) & 0xff;
          const out = (c >>> 8) & 0xff;
          if (into === 1) note.slideInType = m.SlideInType.IntoFromBelow;
          else if (into === 2) note.slideInType = m.SlideInType.IntoFromAbove;
          note.slideOutType = [m.SlideOutType.None, m.SlideOutType.Shift, m.SlideOutType.Legato, m.SlideOutType.OutDown, m.SlideOutType.OutUp][out] ?? m.SlideOutType.None;
        } else if (t === 0x65) {
          for (const [offset, value] of bendPoints(c)) note.addBendPoint(new m.BendPoint(offset, value));
        } else if (t === 0x66) warnings.add('armónicos de tapping no convertidos');
        else if (t === 0x67) warnings.add('trinos no convertidos');
        else if (t === 0x68) note.harmonicType = m.HarmonicType.Artificial;
      }
      beat.addNote(note);
    }
  }
  return beat;
}

/** Pentagramas con notas en alguna parte de la partitura. */
const usedStaves = (measures) => {
  const used = new Set();
  for (const mm of measures) mm.staves.forEach((voices, s) => { if (voices.some((v) => v.some((p) => p.notes.length))) used.add(s); });
  return [...used].sort((a, b) => a - b);
};

const CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

/** Convierte el .ptb al modelo de alphaTab. Devuelve { score, warnings }. */
export async function ptbToScore(bytes) {
  const at = await loadAlphaTab();
  const m = at.model;
  const doc = parsePtb(bytes);
  const warnings = new Set();

  const parts = [];
  for (const [label, sc] of [['guitarra', doc.guitar], ['bajo', doc.bass]]) {
    if (!sc.systems.length) continue;
    const measures = scoreMeasures(sc);
    const staves = usedStaves(measures);
    if (!staves.length) continue;
    const maxStaves = Math.max(...sc.systems.map((s) => s.staves.length));
    const guitars = staffGuitars(sc, maxStaves, warnings);
    parts.push({ label, sc, measures, staves, guitars });
    if (sc.systems.some((s) => s.directions.length)) warnings.add('saltos D.C./D.S./Coda/Fine no convertidos (las repeticiones sí)');
    if (sc.systems.some((s) => s.rhythmSlashes)) warnings.add('barras de ritmo no convertidas');
  }
  if (!parts.length) throw new Error('el .ptb no tiene notas');
  const main = parts[0];
  for (const extra of parts.slice(1)) {
    if (extra.measures.length !== main.measures.length) {
      warnings.add(`la partitura de ${extra.label} tiene otro número de compases (${extra.measures.length} frente a ${main.measures.length}); no se incluye`);
      extra.skip = true;
    }
  }

  const score = new m.Score();
  const info = doc.info;
  score.title = info.title ?? '';
  score.subTitle = info.subtitle ?? '';
  score.artist = info.artist ?? '';
  score.album = info.album ?? '';
  score.music = info.composer ?? '';
  score.words = info.lyricist ?? '';
  score.tab = [info.guitarTranscriber, info.bassTranscriber].filter(Boolean).join(' - ');
  score.copyright = info.copyright ?? '';
  score.instructions = info.guitarNotes ?? info.notes ?? '';

  let firstTempo = true;
  main.measures.forEach((mm) => {
    const mb = new m.MasterBar();
    mb.timeSignatureNumerator = mm.ts.num;
    mb.timeSignatureDenominator = mm.ts.den;
    mb.isRepeatStart = mm.repeatStart;
    if (mm.repeatCount) mb.repeatCount = mm.repeatCount;
    const endings = mm.endings.reduce((bits, e) => bits | ((e.data >>> 16) & 0xff), 0);
    if (endings) mb.alternateEndings = endings;
    for (const t of mm.tempos) {
      if (t.bpm > 0) {
        mb.tempoAutomations.push(m.Automation.buildTempoAutomation(false, 0, t.bpm, 2));
        firstTempo = false;
      }
      if (t.flags & 0x01) mb.tripletFeel = m.TripletFeel.Triplet8th;
      else if (t.flags & 0x02) mb.tripletFeel = m.TripletFeel.Triplet16th;
    }
    score.addMasterBar(mb);
  });
  if (firstTempo && score.masterBars.length) score.masterBars[0].tempoAutomations.push(m.Automation.buildTempoAutomation(false, 0, 120, 2));

  let channel = 0;
  for (const part of parts) {
    if (part.skip) continue;
    for (const s of part.staves) {
      const guitar = part.guitars[s];
      const tuning = guitar?.tuning?.length ? guitar.tuning : (part.label === 'bajo' ? [43, 38, 33, 28] : [64, 59, 55, 50, 45, 40]);
      const track = new m.Track();
      track.name = guitar?.name?.trim() || `${part.label === 'bajo' ? 'Bajo' : 'Guitarra'} ${s + 1}`;
      track.shortName = track.name.slice(0, 10);
      const pi = track.playbackInfo;
      pi.program = guitar?.program ?? (part.label === 'bajo' ? 33 : 25);
      pi.volume = Math.round(((guitar?.volume ?? 104) * 16) / 127);
      pi.balance = Math.round(((guitar?.pan ?? 64) * 16) / 127);
      pi.primaryChannel = CHANNELS[(channel * 2) % CHANNELS.length];
      pi.secondaryChannel = CHANNELS[(channel * 2 + 1) % CHANNELS.length];
      channel++;
      score.addTrack(track);
      const staff = new m.Staff();
      track.addStaff(staff);
      staff.stringTuning.tunings = [...tuning];
      staff.capo = guitar?.capo ?? 0;
      staff.showTablature = true;
      staff.showStandardNotation = true;
      part.measures.forEach((mm) => {
        const bar = new m.Bar();
        bar.keySignature = mm.key.acc;
        bar.keySignatureType = mm.key.minor ? m.KeySignatureType.Minor : m.KeySignatureType.Major;
        staff.addBar(bar);
        const voices = mm.staves[s] ?? [[], []];
        voices.forEach((positions, vi) => {
          if (vi > 0 && !positions.length) return;
          const voice = new m.Voice();
          bar.addVoice(voice);
          for (const pos of positions) voice.addBeat(buildBeat(at, pos, tuning.length, warnings));
          if (!positions.length) {
            const rest = new m.Beat();
            rest.duration = m.Duration.Whole;
            voice.addBeat(rest);
          }
        });
      });
    }
  }
  score.finish(new at.Settings());
  return { score, warnings: [...warnings] };
}

/** Convierte un .ptb (bytes) en un Guitar Pro 7 (.gp). Devuelve { bytes, warnings }. */
export async function ptbToGp(bytes) {
  const at = await loadAlphaTab();
  const { score, warnings } = await ptbToScore(bytes);
  const out = new at.exporter.Gp7Exporter().export(score, new at.Settings());
  return { bytes: out, warnings };
}

async function main([input, output]) {
  if (!input || !output) {
    process.stderr.write('Uso: node scripts/ptb2gp.mjs entrada.ptb salida.gp\n');
    process.exitCode = 2;
    return;
  }
  const { bytes, warnings } = await ptbToGp(readFileSync(input));
  writeFileSync(output, bytes);
  process.stdout.write(`${output} (${bytes.length} bytes)\n`);
  for (const w of warnings) process.stdout.write(`  ⚠ ${w}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
