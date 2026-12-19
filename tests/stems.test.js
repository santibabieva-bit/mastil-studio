import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectModel, installModel, checkPack, modes } from '../scripts/stems-model.mjs';
import { loopPosition, mixerTracks } from '../lab/js/tools/stems.js';
import { alignOverlap } from '../lab/js/audio/stemTempo.js';

test('El ajuste de tempo encuentra el desfase de la señal y no desplaza los silencios', () => {
  const search = Float32Array.from({ length: 512 }, (_,i) => Math.sin(i * 0.11) + Math.cos(i * 0.02));
  assert.equal(alignOverlap(search.slice(70, 454), search, 64), 6);
  assert.equal(alignOverlap(search.slice(52, 436), search, 64), -12);
  assert.equal(alignOverlap(new Float32Array(384), new Float32Array(512), 64), 0);
});

test('El modo combinado necesita los tres modelos y el especialista solo uno', () => {
  assert.deepEqual(modes.get('ensemble'), ['demucs','bs','mel']);
  assert.deepEqual(modes.get('guitar'), ['mel']);
  assert.deepEqual(modes.get('high'), ['bs']);
  assert.deepEqual(modes.get('fast'), ['demucs']);
});

test('DeFormer separa 12 canales sin duplicar la suma de las guitarras', () => {
  assert.deepEqual(modes.get('deformer'), ['deformer']);
  const channels = mixerTracks('deformer');
  assert.equal(Object.keys(channels).length, 12);
  assert.ok(channels.ac_guitar && channels.e_guitar && !channels.guitar);
});

test('La comprobación de modelos distingue archivos ausentes y modelos desconocidos', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'roformer-test-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  for (const id of ['mel','bs','deformer']) {
    const state = await checkPack(join(dir, 'models'), id);
    assert.deepEqual(state, { ready:false, hasWeights:false, hasConfig:false });
  }
  await assert.rejects(checkPack(dir, 'unknown', true), /desconocido/);
  assert.deepEqual(await readdir(dir), []);
});

test('La posición del bucle conserva las fracciones al repetir A/B', () => {
  assert.equal(loopPosition(7, 0, 0), 7);
  assert.equal(loopPosition(5, 2, 5), 2);
  assert.equal(loopPosition(11.25, 2, 5), 2.25);
});

test('El instalador rechaza pesos corruptos sin publicarlos', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'stem-test-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  assert.equal((await inspectModel(dir)).ready, false);
  await assert.rejects(installModel(dir, async () => new Response('invalid')), /SHA-256/);
  assert.deepEqual(await readdir(dir), []);
});

test('Repara solo el YAML cuando los pesos ya son válidos', async t => {
  const file = '5c90dfd2-34c22ccb.th';
  const weights = await readFile(new URL('../models/' + file, import.meta.url)).catch(() => null);
  if (!weights) return t.skip('Modelo local opcional');
  const dir = await mkdtemp(join(tmpdir(), 'stem-test-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(dir, file), weights);
  assert.equal((await installModel(dir, () => assert.fail('Descarga innecesaria'))).ready, true);
});
