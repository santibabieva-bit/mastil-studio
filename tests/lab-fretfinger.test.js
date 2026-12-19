import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRun, pairs, materials, lessons } from '../lab/js/core/connections.js';
import { buildFlow, materials as flowMaterials, modes } from '../lab/js/core/cagedFlow.js';
import { slurs } from '../lab/js/core/fretfinger.js';

const base = { root: 0, scale: 'major', pair: 'CA', length: 2, reverse: 0, string: 5, seed: 0, degree: 3, art: 'pick', bars: 2 };
const playable = (events, label) => events.forEach((n, i) => {
  const prev = events[i - 1];
  if (!n.f) return assert.equal(n.finger, 0, label);
  assert.ok(n.finger >= 1 && n.finger <= 4, label);
  if (!prev?.f || n.art === 'S' || prev.slide) return;
  if (n.f !== prev.f) assert.notEqual(n.finger, prev.finger, `${label}: mismo dedo en dos trastes`);
  else if (n.s !== prev.s) assert.ok(n.finger !== 4 || prev.finger !== 4, `${label}: cejilla de meñique`);
  if (n.art) assert.ok(slurs(prev, n, n.art), `${label}: ligado imposible`);
});

test('Conectando patrones y CAGED Flow no piden digitaciones imposibles', () => {
  for (let root = 0; root < 12; root++) {
    for (const { id } of materials) for (const pair of pairs) for (const lesson of Object.keys(lessons)) for (const art of ['pick', 'legato', 'slide']) {
      playable(buildRun({ ...base, root, scale: id, pair, lesson, art }).events, `${root} ${id} ${pair} ${lesson} ${art}`);
    }
    for (const material in flowMaterials) for (const mode in modes) for (const down of [false, true]) {
      playable(buildFlow({ root, material, mode, down, string: mode === 'horizontal' ? 0 : undefined }).events, `${root} ${material} ${mode}`);
    }
  }
});
