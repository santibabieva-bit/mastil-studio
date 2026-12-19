import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { TAB_TOPICS } from '../lab/js/core/tabcatalog.js';
import { MANIFEST } from '../lab/js/tools/manifest.js';
import { CONVERT_EXTENSIONS, TAB_EXTENSIONS, isGenericTitle, keyName, labelFromFile, naturalCompare, pickGuitarTrack, slugify } from '../lab/js/core/tabmeta.js';
import { addIgnore, addManifestEntry, applyPlan, buildPlan, matchesTopic, planTable } from '../scripts/tab-import.mjs';
import { ptbToGp } from '../scripts/ptb2gp.mjs';
import { noteData, posData, writePtb } from './helpers/ptb-writer.js';

test('catálogo: ids únicos, carpetas en kebab-case y archivos que el Lab sabe abrir', () => {
  const ids = new Set(MANIFEST.map((t) => t.id));
  for (const topic of TAB_TOPICS) {
    assert.ok(ids.has(topic.id), `${topic.id} está en el manifiesto`);
    assert.match(topic.folder, /^[a-z0-9-]+$/);
    assert.ok(topic.summary && topic.intro, `${topic.id} tiene resumen e introducción`);
    const itemIds = topic.items.map((i) => i.id);
    assert.equal(new Set(itemIds).size, itemIds.length, `ids repetidos en ${topic.id}`);
    for (const item of topic.items) {
      assert.ok(item.file.startsWith(`./assets/${topic.folder}/`), item.file);
      assert.ok(TAB_EXTENSIONS.some((e) => item.file.toLowerCase().endsWith(e)), item.file);
    }
  }
  assert.equal(new Set(TAB_TOPICS.map((t) => t.id)).size, TAB_TOPICS.length);
});

test('CAGED de Molly conserva los seis niveles y reutiliza las partituras repetidas', () => {
  const { items } = TAB_TOPICS.find(t => t.id === 'caged-molly');
  assert.equal(items.length, 421);
  assert.equal(new Set(items.map(i => i.level)).size, 6);
  assert.equal(new Set(items.map(i => i.file)).size, 398);
  assert.equal(new Set(items.map(i => i.sha1)).size, 398);
  assert.equal(items.filter(i => i.label.endsWith('Play-Along')).length, 151);
  assert.ok(items.every(i => i.group && i.file.endsWith('.musicxml')));
});

test('catálogo: Economy picking conserva sus 30 ejercicios, ids y orden', () => {
  const eco = TAB_TOPICS.find((t) => t.id === 'economy');
  assert.deepEqual(eco.items.map((i) => i.id), Array.from({ length: 30 }, (_, i) => `ex${i + 1}`));
  assert.equal(eco.items[0].file, './assets/economy/ex01.gpx');
  assert.equal(eco.items[15].file, './assets/economy/example16.gpx');
  assert.equal(new Set(eco.items.map((i) => i.group)).size, 2);
});

test('tabmeta: tonalidad, orden natural, etiquetas y slugs', () => {
  assert.equal(keyName(0), 'C');
  assert.equal(keyName(-3), 'E♭');
  assert.equal(keyName(1, true), 'Em');
  assert.deepEqual(['ex10', 'ex2', 'ex1'].sort(naturalCompare), ['ex1', 'ex2', 'ex10']);
  assert.equal(labelFromFile('ex01.gpx'), 'Ejercicio 1');
  assert.equal(labelFromFile('alt_picking-3.gp5'), 'Alt picking 3');
  assert.equal(slugify('Sweep Picking (Avanzado)'), 'sweep-picking-avanzado');
  assert.equal(slugify('Técnica de púa'), 'tecnica-de-pua');
  assert.ok(isGenericTitle('Untitled'));
  assert.ok(!isGenericTitle('Arpegio de La menor'));
  assert.ok(CONVERT_EXTENSIONS.includes('.ptb'));
});

test('pickGuitarTrack: la primera guitarra, no el bajo ni la batería', () => {
  const t = (name, program, extra = {}) => ({ name, playbackInfo: { program }, staves: [{ tuning: [64, 59], isPercussion: false, ...extra }] });
  assert.equal(pickGuitarTrack({ tracks: [t('Drums', 0, { isPercussion: true }), t('Bass', 33), t('Lead', 29)] }), 2);
  assert.equal(pickGuitarTrack({ tracks: [t('Bajo', 0), t('Piano', 0)] }), 1);
  assert.equal(pickGuitarTrack({ tracks: [] }), 0);
});

test('matchesTopic: reconoce la carpeta por id, título o alias', () => {
  const eco = { id: 'economy', title: 'Economy picking', aliases: ['rick graham economy'] };
  assert.ok(matchesTopic('Economy', eco));
  assert.ok(matchesTopic('Rick Graham - Economy Picking', eco));
  assert.ok(matchesTopic('economy_picking', eco));
  assert.ok(!matchesTopic('Sweep picking', eco));
  assert.ok(matchesTopic('Picking', eco));
  assert.ok(!matchesTopic('Picking', eco, { strict: true }));
  assert.ok(matchesTopic('Rick Graham - Economy Picking', eco, { strict: true }));
});

test('addManifestEntry y addIgnore: insertan una vez y en su sitio', () => {
  const manifest = [
    'export const MANIFEST = [',
    '  { id: "a", title: "A", group: "practice", icon: "x", summary: "s", load: () => import(\'./a.js\') },',
    '  { id: "b", title: "B", group: "play", icon: "x", summary: "s", load: () => import(\'./b.js\') },',
    '];',
  ].join('\n');
  const topic = { id: 'sweep', title: 'Sweep', group: 'practice', icon: '↯', summary: 'Barridos' };
  const out = addManifestEntry(manifest, topic);
  const lines = out.split('\n');
  assert.match(lines[2], /id: "sweep".*makeSection\("sweep"\)/);
  assert.equal(addManifestEntry(out, topic), out);
  const ignore = 'node_modules/\n\n# Ejercicios de Guitar Pro de cursos de pago (solo en local)\nlab/assets/economy/\n';
  const ig = addIgnore(ignore, 'sweep');
  assert.match(ig, /lab\/assets\/economy\/\nlab\/assets\/sweep\//);
  assert.equal(addIgnore(ig, 'sweep'), ig);
});

test('buildPlan y applyPlan: tema nuevo con grupos, duplicados y .ptb convertido', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tabimport-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, 'origen');
  const song = (fret) => writePtb({ title: 'Untitled', guitar: { guitars: [{ name: 'Gtr' }], systems: [{ staves: [{ voices: [[{ position: 0, data: posData(1), notes: [{ stringData: noteData(0, fret) }] }]] }] }] } });
  mkdirSync(join(src, 'Sweep Picking', 'Nivel 1'), { recursive: true });
  writeFileSync(join(src, 'Sweep Picking', 'Nivel 1', 'ex10.ptb'), song(10));
  writeFileSync(join(src, 'Sweep Picking', 'Nivel 1', 'ex2.ptb'), song(2));
  writeFileSync(join(src, 'Sweep Picking', 'ex1.gp'), (await ptbToGp(song(1))).bytes);
  writeFileSync(join(src, 'Sweep Picking', 'notas.txt'), 'no es una tab');
  // Duplicado por contenido de algo ya importado en el catálogo.
  mkdirSync(join(src, 'Economy'));
  const dup = (await ptbToGp(song(5))).bytes;
  writeFileSync(join(src, 'Economy', 'copia.gp'), dup);
  const { sha1 } = await import('../scripts/tab-import.mjs');
  const catalog = [{ id: 'economy', title: 'Economy picking', group: 'practice', icon: '⇅', summary: 's', intro: 'i', folder: 'economy', items: [{ id: 'ex1', label: 'x', file: './assets/economy/x.gp', sha1: sha1(dup) }] }];

  mkdirSync(join(src, 'Licks'));
  writeFileSync(join(src, 'Licks', 'l1.gp'), (await ptbToGp(song(7))).bytes);
  const plan = await buildPlan(src, { catalog, tools: [{ id: 'drills', title: 'Drills técnicos' }, { id: 'licks', title: 'Licks y respuesta' }] });
  // «Licks» chocaría con la herramienta «licks»: el plan le da otro id.
  const licks = plan.topics.find((t) => t.source === 'Licks');
  assert.equal(licks.id, 'licks-tabs');
  plan.topics = plan.topics.filter((t) => t !== licks);
  assert.deepEqual(plan.ignored, [join('Sweep Picking', 'notas.txt')]);
  const [eco, sweep] = plan.topics;
  assert.equal(eco.action, 'existing');
  assert.equal(eco.items[0].status, 'duplicate');
  assert.equal(sweep.action, 'new');
  assert.equal(sweep.id, 'sweep-picking');
  assert.deepEqual(sweep.items.map((i) => [i.group, i.file, i.convert]), [[null, 'ex1.gp', false], ['Nivel 1', 'ex2.gp', true], ['Nivel 1', 'ex10.gp', true]]);
  assert.deepEqual(sweep.items.map((i) => i.label), ['Ejercicio 1', 'Ejercicio 2', 'Ejercicio 10']);
  assert.match(planTable(plan), /\| Sweep Picking \| sweep-picking \| nueva \| 3 \| 0 \| 0 \| 2 \| 0 \|/);

  // Sin resumen ni introducción no se aplica un tema nuevo.
  const lab = join(dir, 'lab');
  mkdirSync(join(lab, 'js'), { recursive: true });
  const files = { catalogFile: join(dir, 'tabcatalog.js'), manifestFile: join(dir, 'manifest.js'), gitignoreFile: join(dir, '.gitignore'), labDir: lab };
  writeFileSync(files.catalogFile, `export const TAB_TOPICS = ${JSON.stringify(catalog)};\n`);
  writeFileSync(files.manifestFile, 'export const MANIFEST = [\n  { id: "economy", title: "Economy picking", group: "practice", icon: "⇅", summary: "s", load: () => import(\'./economy.js\') },\n];\n');
  writeFileSync(files.gitignoreFile, '# Ejercicios de Guitar Pro de cursos de pago (solo en local)\nlab/assets/economy/\n');
  await assert.rejects(applyPlan(plan, files), /resumen e introducción/);
  await assert.rejects(applyPlan({ topics: [{ ...sweep, folder: '../..' }] }, files), /no válidos/);
  const empty = join(dir, 'vacio.js');
  writeFileSync(empty, 'export const TAB_TOPICS = [];');
  await assert.rejects(applyPlan({ topics: [{ ...sweep, id: 'economy', folder: 'otra', summary: 's', intro: 'i' }] }, { ...files, catalogFile: empty }), /ya es una herramienta/);
  await assert.rejects(applyPlan({ topics: [{ ...sweep, items: [{ ...sweep.items[0], file: '../x.gp' }] }] }, files), /no válido/);

  sweep.summary = 'Barridos de arpegio en Guitar Pro.';
  sweep.intro = 'Barre la púa en un solo gesto. Empieza lento.';
  sweep.icon = '↯';
  const done = await applyPlan(plan, files);
  assert.equal(done.length, 3);
  for (const f of ['ex1.gp', 'ex2.gp', 'ex10.gp']) assert.ok(existsSync(join(lab, 'assets', 'sweep-picking', f)), f);
  const { TAB_TOPICS: after } = await import(`${pathToFileURL(files.catalogFile).href}?t=1`);
  const topic = after.find((t) => t.id === 'sweep-picking');
  assert.deepEqual(topic.items.map((i) => i.id), ['ex1', 'ex2', 'ex10']);
  assert.deepEqual(topic.items.map((i) => i.n), [1, 2, 3]);
  assert.equal(topic.items[1].from, 'ex2.ptb');
  assert.equal(topic.items[1].group, 'Nivel 1');
  assert.deepEqual(topic.aliases, ['sweep picking']);
  assert.equal(after.find((t) => t.id === 'economy').items.length, 1);
  assert.match(readFileSync(files.manifestFile, 'utf8'), /makeSection\("sweep-picking"\)/);
  assert.match(readFileSync(files.gitignoreFile, 'utf8'), /lab\/assets\/sweep-picking\//);

  // Repetir la importación no duplica nada.
  const again = await buildPlan(src, { catalog: after, tools: [] });
  assert.ok(again.topics.filter((t) => t.source !== 'Licks').every((t) => t.items.every((i) => i.status === 'duplicate')));
  assert.equal(again.topics.find((t) => t.source === 'Sweep Picking').id, 'sweep-picking');

  // Reimportar la carpeta de un curso que ya es un tema: sus subcarpetas son grupos de ese tema.
  const course = await buildPlan(join(src, 'Sweep Picking'), { catalog: after, tools: [] });
  assert.equal(course.topics.length, 1);
  assert.equal(course.topics[0].id, 'sweep-picking');
  assert.equal(course.topics[0].action, 'existing');
  assert.deepEqual(course.topics[0].items.map((i) => [i.group, i.status]), [[null, 'duplicate'], ['Nivel 1', 'duplicate'], ['Nivel 1', 'duplicate']]);
});
