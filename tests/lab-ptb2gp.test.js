import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

import { parsePtb, ptbToGp, ptbToScore } from '../scripts/ptb2gp.mjs';
import { barData, noteData, posData, timeData, writePtb } from './helpers/ptb-writer.js';

const at = await import(pathToFileURL(resolve('lab/vendor/alphatab/alphaTab.core.min.mjs')).href);

// Compás 1 (posiciones 0-3): cuatro negras con púa abajo, hammer-on (5→7 en la 6.ª), palm mute y bend.
// Barra en la posición 4. Compás 2 (5-7): tresillo de corcheas con slide y una negra… en 2/4.
const q = 4;
const e = 8;
const song = () => writePtb({
  title: 'Ejercicio sintético',
  artist: 'Mástil Lab',
  guitar: {
    guitars: [{ name: 'Guitarra rítmica', program: 29, tuning: [64, 59, 55, 50, 45, 40] }],
    tempos: [{ bpm: 90 }],
    systems: [{
      startBar: { data: barData(3), time: timeData(4, 4), key: 1 },
      endBar: barData(4, 3),
      staves: [{
        voices: [[
          { position: 0, data: posData(q, 0x100), notes: [{ stringData: noteData(5, 3) }] },
          { position: 1, data: posData(q), notes: [{ stringData: noteData(5, 5), flags: 0x08 }] },
          { position: 2, data: posData(q, 0x2000), notes: [{ stringData: noteData(5, 7) }] },
          { position: 3, data: posData(q), notes: [{ stringData: noteData(2, 7), complex: [(0x65 << 24) | (4 << 4)] }] },
          { position: 5, beaming: (2 << 3) | 1, data: posData(e, 0x80), notes: [{ stringData: noteData(0, 5), complex: [(0x64 << 24) | (1 << 8)] }] },
          { position: 6, beaming: (2 << 3) | 1, data: posData(e), notes: [{ stringData: noteData(0, 7) }] },
          { position: 7, beaming: (2 << 3) | 1, data: posData(e), notes: [{ stringData: noteData(0, 8), flags: 0x01 }] },
          { position: 8, data: posData(q, 0x04) },
        ]],
      }],
      barlines: [{ position: 4, data: barData(0), time: timeData(2, 4), key: 1 }],
    }],
  },
});

test('parsePtb lee cabecera, guitarras, tempo, sistemas, barras y notas', () => {
  const doc = parsePtb(song());
  assert.equal(doc.version, 4);
  assert.equal(doc.info.title, 'Ejercicio sintético');
  assert.equal(doc.info.artist, 'Mástil Lab'.normalize());
  assert.equal(doc.guitar.guitars[0].name, 'Guitarra rítmica');
  assert.deepEqual(doc.guitar.guitars[0].tuning, [64, 59, 55, 50, 45, 40]);
  assert.equal(doc.guitar.tempos[0].bpm, 90);
  assert.equal(doc.guitar.systems.length, 1);
  assert.equal(doc.guitar.systems[0].staves[0].voices[0].length, 8);
  assert.equal(doc.guitar.systems[0].barlines[0].position, 4);
  assert.equal(doc.bass.systems.length, 0);
});

test('parsePtb rechaza lo que no es Power Tab 1.7', () => {
  assert.throws(() => parsePtb(new Uint8Array([1, 2, 3, 4, 5, 6])), /firma/);
  assert.throws(() => parsePtb(writePtb({ version: 3 })), /versión/);
  assert.throws(() => parsePtb(song().subarray(0, 60)), /truncado/);
});

test('ptbToScore: compases, compás, tonalidad, tempo y repeticiones', async () => {
  const { score } = await ptbToScore(song());
  assert.equal(score.title, 'Ejercicio sintético');
  assert.equal(score.masterBars.length, 2);
  assert.equal(score.tempo, 90);
  const [m1, m2] = score.masterBars;
  assert.deepEqual([m1.timeSignatureNumerator, m1.timeSignatureDenominator], [4, 4]);
  assert.deepEqual([m2.timeSignatureNumerator, m2.timeSignatureDenominator], [2, 4]);
  assert.equal(m1.isRepeatStart, true);
  assert.equal(m2.repeatCount, 3);
  assert.equal(score.tracks[0].staves[0].bars[0].keySignature, 1);
  assert.equal(score.tracks[0].name, 'Guitarra rítmica');
  assert.equal(score.tracks[0].playbackInfo.program, 29);
});

test('ptbToScore: cuerdas, trastes y técnicas de cada nota', async () => {
  const { score } = await ptbToScore(song());
  const at0 = at.model;
  const [b1, b2] = score.tracks[0].staves[0].bars.map((b) => b.voices[0].beats);
  const n = (beat) => beat.notes[0];
  // Cuerda 5 de Power Tab (6.ª, la más grave) → cuerda 1 de alphaTab; traste 3 = Sol (43).
  assert.equal(n(b1[0]).string, 1);
  assert.equal(n(b1[0]).fret, 3);
  assert.equal(n(b1[0]).realValue, 43);
  assert.equal(b1[0].pickStroke, at0.PickStroke.Down);
  assert.equal(n(b1[1]).isHammerPullOrigin, true);
  assert.equal(n(b1[2]).isPalmMute, true);
  assert.ok(n(b1[3]).hasBend);
  assert.equal(b1[3].duration, at0.Duration.Quarter);
  assert.equal(b2[0].pickStroke, at0.PickStroke.Up);
  assert.equal(b2[0].tupletNumerator, 3);
  assert.equal(b2[0].tupletDenominator, 2);
  assert.equal(n(b2[0]).slideOutType, at0.SlideOutType.Shift);
  assert.equal(n(b2[0]).string, 6);
  assert.equal(n(b2[2]).isTieDestination, true);
  assert.equal(b2[3].isRest, true);
});

test('ptbToGp: el .gp exportado se vuelve a abrir con alphaTab', async () => {
  const { bytes, warnings } = await ptbToGp(song());
  assert.ok(bytes.length > 500);
  assert.deepEqual(warnings, []);
  const back = at.importer.ScoreLoader.loadScoreFromBytes(bytes, new at.Settings());
  assert.equal(back.masterBars.length, 2);
  assert.equal(back.tempo, 90);
  assert.equal(back.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].realValue, 43);
  assert.equal(back.tracks[0].staves[0].bars[0].voices[0].beats[1].notes[0].isHammerPullOrigin, true);
});

test('ptbToGp: varios pentagramas con «Guitar In» y avisos de lo que no se convierte', async () => {
  const bytes = writePtb({
    guitar: {
      guitars: [{ name: 'Gtr I' }, { name: 'Gtr II', program: 30, tuning: [62, 57, 53, 48, 43, 38] }],
      guitarIns: [{ staff: 0, guitars: 0b01 }, { staff: 1, guitars: 0b10 }],
      systems: [{
        staves: [
          { voices: [[{ position: 0, data: posData(1, 0x1000), notes: [{ stringData: noteData(0, 0) }] }]] },
          { voices: [[{ position: 0, data: posData(1), notes: [{ stringData: noteData(5, 0) }] }]] },
        ],
      }],
    },
  });
  const { score, warnings } = await ptbToScore(bytes);
  assert.deepEqual(score.tracks.map((t) => t.name), ['Gtr I', 'Gtr II']);
  assert.deepEqual(score.tracks[1].staves[0].tuning, [62, 57, 53, 48, 43, 38]);
  assert.equal(score.tracks[1].staves[0].bars[0].voices[0].beats[0].notes[0].realValue, 38);
  assert.notEqual(score.tracks[0].playbackInfo.primaryChannel, score.tracks[1].playbackInfo.primaryChannel);
  assert.ok(warnings.some((w) => /trémolo de púa/.test(w)));
  assert.equal(score.tempo, 120);
});
