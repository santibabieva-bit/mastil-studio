import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

import { NECK_LEAD_MS, neckLeadDelay, tempoAt } from '../lab/js/ui/score.js';
import { ptbToScore } from '../scripts/ptb2gp.mjs';
import { noteData, posData, writePtb } from './helpers/ptb-writer.js';

await import(pathToFileURL(resolve('lab/vendor/alphatab/alphaTab.core.min.mjs')).href);

// Negra, corchea, corchea y blanca a 100 bpm: 600, 300, 300 y 1200 ms.
const song = async (bpm = 100) => (await ptbToScore(writePtb({
  guitar: {
    guitars: [{ name: 'Gtr' }],
    tempos: [{ bpm }],
    systems: [{ staves: [{ voices: [[4, 8, 8, 2].map((d, i) => ({ position: i, data: posData(d), notes: [{ stringData: noteData(0, i) }] }))] }] }],
  },
}))).score;

test('neckLeadDelay: enciende la nota siguiente NECK_LEAD_MS antes de que suene', async () => {
  const score = await song(100);
  const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
  assert.equal(NECK_LEAD_MS, 300);
  assert.equal(tempoAt(beats[0], score), 100);
  assert.equal(neckLeadDelay(beats[0], beats[1], score), 600 - 300);
  // En una corchea (300 ms) el adelanto se limita a media nota.
  assert.equal(neckLeadDelay(beats[1], beats[2], score), 150);
  // A media velocidad todo dura el doble.
  assert.equal(neckLeadDelay(beats[0], beats[1], score, 0.5), 1200 - 300);
});
