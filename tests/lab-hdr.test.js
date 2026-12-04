import test from 'node:test';
import assert from 'node:assert/strict';

import { parseHDR } from '../lab/js/ui/hdr.js';

const header = (w, h) => Array.from(new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`));

test('reads flat RGBE pixels (value = mantissa · 2^(e-136))', () => {
  // 2×1: (128,64,0,e=129) → 1, .5, 0 · (0,0,0,0) → negro
  const bytes = new Uint8Array([...header(2, 1), 128, 64, 0, 129, 0, 0, 0, 0]);
  const { width, height, data } = parseHDR(bytes);
  assert.equal(width, 2); assert.equal(height, 1);
  assert.deepEqual([...data], [1, 0.5, 0, 0, 0, 0]);
});

test('reads run-length compressed scanlines', () => {
  const w = 8;
  // Cada canal: un tramo repetido de 8 (128+8) con su valor.
  const line = [2, 2, 0, w, 136, 128, 136, 128, 136, 128, 136, 130];
  const { data } = parseHDR(new Uint8Array([...header(w, 2), ...line, ...line]));
  assert.equal(data.length, w * 2 * 3);
  // 128 · 2^(130-136) = 2
  assert.ok(data.every((v) => v === 2));
});

test('rejects files that are not Radiance HDR', () => {
  assert.throws(() => parseHDR(new TextEncoder().encode('PNG...')), /\.hdr/);
});
