import test from 'node:test';
import assert from 'node:assert/strict';
import { units } from '../lab/js/tools/rockAttitude.js';
import { checkTab } from '../scripts/check-tab-png.mjs';

test('Rock Attitude ofrece alphaTex solo para los PNG y conserva los PDF', () => {
  const tabs = units.filter(u => u.tex);
  assert.equal(new Set(tabs.map(u => u.tex)).size, 40);
  assert.deepEqual([0, 1, 2].map(level => tabs.filter(u => u.level === level).length), [14, 15, 11]);
  for (const unit of units) {
    assert.equal(unit.tex, unit.sheet.endsWith('.pdf') ? null : unit.sheet.replace(/\.png$/, '.alphatex'));
  }
});

test('El revisor mide la duración escrita y detecta compases incompletos', () => {
  const result = checkTab(':4 5.2 7.2 8.2 7.2 | 5.2{gr} 7.2 8.2 7.2 5.2 | 3.2');
  assert.equal(result.bars, 3);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /compás 3/);
  assert.throws(() => checkTab(':1 r'), /sin notas/);
});
