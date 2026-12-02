import test from 'node:test';
import assert from 'node:assert/strict';

import { QUALITY, QUALITY_LEVELS, autoQuality, createGovernor, lowerQuality } from '../lab/js/ui/stage3dpost.js';

test('quality levels: auto plus three presets, from heaviest to lightest', () => {
  assert.deepEqual(QUALITY_LEVELS.map(([id]) => id), ['auto', 'ultra', 'medium', 'low']);
  assert.ok(QUALITY.ultra.dof && QUALITY.ultra.post);
  assert.ok(QUALITY.medium.post && !QUALITY.medium.dof);
  assert.ok(!QUALITY.low.post);
  assert.ok(QUALITY.ultra.dpr > QUALITY.medium.dpr && QUALITY.medium.dpr > QUALITY.low.dpr);
});

test('auto starts on Ultra on desktop and Media on touch devices', () => {
  const env = (coarse, cores = 8) => ({ matchMedia: () => ({ matches: coarse }), navigator: { hardwareConcurrency: cores } });
  assert.equal(autoQuality(env(false)), 'ultra');
  assert.equal(autoQuality(env(true)), 'medium');
  assert.equal(autoQuality(env(false, 2)), 'medium');
});

test('governor steps down only after sustained slow frames, and never below Baja', () => {
  const g = createGovernor({ limitMs: 24, patience: 30 });
  for (let i = 0; i < 200; i += 1) assert.equal(g.sample(16.7), false);
  // un tirón suelto (o una pestaña en pausa) no cuenta
  assert.equal(g.sample(400), false);
  let fired = false;
  for (let i = 0; i < 200 && !fired; i += 1) fired = g.sample(40);
  assert.ok(fired);
  assert.equal(lowerQuality('ultra'), 'medium');
  assert.equal(lowerQuality('medium'), 'low');
  assert.equal(lowerQuality('low'), 'low');
});
