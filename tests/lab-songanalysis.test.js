import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSmoother, pickFrettingHand } from '../lab/js/ui/handtrack.js';
import { analyzeSong, assignHand, assignPicking, detectKey, romanFor } from '../lab/js/core/songanalysis.js';
import { buildTimeline, msToTick, tickToMs, extractSong, indexAt, playbackBars } from '../lab/js/core/songmodel.js';
import { anchorProblem, scoreToVideo, videoToScore } from '../lab/js/core/videosync.js';

const at = await import('../lab/vendor/alphatab/alphaTab.core.min.mjs');

function load(tex) {
  const importer = new at.importer.AlphaTexImporter();
  importer.initFromString(tex, new at.Settings());
  const score = importer.readScore();
  const song = extractSong(score, 0);
  return { score, song, timeline: buildTimeline(song, playbackBars(at, score)) };
}

const HEAD = '\\title "Prueba" \\artist "Yo" \\tempo 120\n.\n';

test('modelo: cuerdas de aguda a grave, dedos y técnicas del fichero', () => {
  const { song } = load(`${HEAD}:4 5.3{h lf 2} 7.3{lf 4} 7.3{b (0 4)} 5.2{v}`);
  assert.deepEqual(song.tuning, [64, 59, 55, 50, 45, 40]);
  const [a, b, c, d] = song.beats;
  assert.deepEqual([a.notes[0].s, a.notes[0].f, a.notes[0].finger, a.notes[0].hopo], [2, 5, 1, true]);
  assert.equal(b.notes[0].hopoDest, true);
  assert.equal(c.notes[0].bend, 2);
  assert.equal(d.notes[0].vibrato, true);
});

test('línea de tiempo: repeticiones y cambios de tempo', () => {
  const { timeline } = load(`${HEAD}\\ro :1 5.1 | \\rc 2 :1 7.1 | \\tempo 60 :1 8.1`);
  assert.deepEqual(timeline.bars.map((b) => [b.bar, b.pass, Math.round(b.t)]), [[0, 1, 0], [1, 1, 2000], [0, 2, 4000], [1, 2, 6000], [2, 1, 8000]]);
  assert.equal(Math.round(timeline.duration), 12000);
  assert.equal(timeline.events[indexAt(timeline.events, 4100)].beat, 0);
  assert.equal(indexAt(timeline.events, -1), -1);
});

test('sincronía: inicio, puntos, desfase y orden', () => {
  const sync = { start: 10, anchors: [], nudge: 0 };
  assert.equal(videoToScore(sync, 12), 2000);
  assert.equal(scoreToVideo(sync, 2000), 12);
  sync.anchors = [{ video: 15, score: 4000 }, { video: 19, score: 8000 }];
  assert.equal(videoToScore(sync, 12.5), 2000);
  assert.equal(videoToScore(sync, 17), 6000);
  assert.equal(videoToScore(sync, 21), 10000);
  assert.equal(scoreToVideo(sync, 6000), 17);
  sync.nudge = 0.5;
  assert.equal(videoToScore(sync, 15.5), 4000);
  assert.equal(anchorProblem(sync, { video: 9, score: 2000 }) !== null, true);
  assert.equal(anchorProblem(sync, { video: 12, score: 2000 }), null);
});

test('tonalidad y numerales', () => {
  const { song } = load(`${HEAD}(0.5 2.4 2.3 1.2) (3.6 2.5 0.4) | (2.4 2.3 1.2 0.5)`);
  const key = detectKey(song);
  assert.equal(key.name, 'A menor');
  assert.equal(romanFor(9, 'm', key), 'i');
  assert.equal(romanFor(5, 'maj', key), '♭VI');
  assert.equal(romanFor(4, '7', key), 'V7');
});

test('posiciones: caja 1 de pentatónica y cambio de posición', () => {
  const { song } = load(`${HEAD}:8 5.6 8.6 5.5 7.5 5.4 7.4 5.3 7.3 | 12.2 15.2 12.1 15.1 r r r r`);
  const hand = assignHand(song);
  assert.equal(hand[0].position, 5);
  assert.deepEqual([hand[0].fingers[0], hand[1].fingers[0], hand[3].fingers[0]], [1, 4, 3]);
  assert.equal(hand[8].position, 12);
  assert.equal(hand[0].sources[0], 'sugerido');
});

test('dedos escritos mandan y el slide conserva el dedo', () => {
  const { song } = load(`${HEAD}:4 7.3{lf 4} 5.3 7.3{sl} 9.3`);
  const hand = assignHand(song);
  assert.equal(hand[0].position, 5);
  assert.equal(hand[0].sources[0], 'fichero');
  assert.equal(hand[3].fingers[0], hand[2].fingers[0]);
});

test('púa: alterna por subdivisión, sweep y ligados', () => {
  const { song } = load(`${HEAD}:8 5.3 5.3 5.3{h} 7.3 :16 8.1 8.1 :16 7.4 7.3 5.2 5.1 r r r r r r`);
  const picks = assignPicking(song);
  assert.deepEqual(picks.slice(0, 4).map((p) => p.stroke), ['down', 'up', 'down', 'ligado']);
  assert.equal(picks[7].stroke, 'sweep-down');
});

test('análisis: secciones, técnicas, pasajes difíciles y plan', () => {
  const fast = ':16 5.1 8.1 5.2 8.2 5.3 7.3 5.4 7.4 12.1 15.1 12.2 15.2 3.3 5.3 17.1 20.1';
  const { song } = load(`\\tempo 160\n.\n\\section "Intro" :1 5.6 | \\section "Solo" ${fast} | :2 7.3{b (0 6)} 5.2{v}`);
  const a = analyzeSong(song);
  assert.deepEqual(a.sections.map((s) => [s.name, s.from, s.to]), [['Intro', 0, 0], ['Solo', 1, 2]]);
  assert.ok(a.techniques.some((t) => t.id === 'bend' && t.bars.includes(2)));
  assert.equal(a.hard[0].from <= 1 && a.hard[0].to >= 1, true);
  assert.equal(a.hard[0].targetBpm, 160);
  assert.ok(a.hard[0].startBpm < 160);
  assert.ok(a.hard[0].steps.length >= 2);
  assert.match(a.guide[1].text, /traste 5, 1\.ª cuerda/);
  assert.equal(a.guide.length, song.beats.length);
});

test('sin marcadores, las partes repetidas reciben la misma letra', () => {
  const block = 'r.1 | 5.1.4 7.1.4 8.1.4 7.1.4 | r.1 | r.1';
  const other = '3.6.1 | 3.5.1 | 3.4.1 | 3.3.1';
  const { song } = load(`\\tempo 100\n.\n${block} | ${other} | ${block}`);
  assert.deepEqual(analyzeSong(song).sections.map((s) => s.name), ['Parte A', 'Parte B', 'Parte A']);
});

test('mano del mástil: elige por el lado y descarta la de la púa', () => {
  const hand = (x) => Array.from({ length: 21 }, () => ({ x, y: 0.5 }));
  const pick = hand(0.3);
  const neck = hand(0.7);
  assert.equal(pickFrettingHand([pick, neck], 'right'), neck);
  assert.equal(pickFrettingHand([pick, neck], 'left'), pick);
  assert.equal(pickFrettingHand([pick], 'right'), null);
  const smoother = createSmoother({ holdMs: 100 });
  assert.equal(smoother.push(neck, 0).opacity, 1);
  assert.equal(smoother.push(null, 50).opacity, 0.5);
  assert.equal(smoother.push(null, 200), null);
});

const fingersOf = (tex) => {
  const { song } = load(`\\tempo 100\n.\n${tex}`);
  const hand = assignHand(song);
  return hand.map((h) => h.fingers.join('+'));
};
const strokes = (tex, tempo = 100) => assignPicking(load(`\\tempo ${tempo}\n.\n${tex}`).song).filter(Boolean).map((p) => p.stroke);

test('digitación: tapping, cuerdas al aire y arpegios abiertos', () => {
  const { song } = load(`${HEAD}:16 12.1{tt h} 5.1{h} 8.1{h} 5.1`);
  const hand = assignHand(song);
  assert.deepEqual(hand.map((h) => h.position), [null, 5, 5, 5]);
  assert.deepEqual(hand.map((h) => h.fingers[0]), [null, 1, 4, 1]);
  assert.deepEqual(fingersOf(':4 0.6 0.5 0.4 0.3'), ['0', '0', '0', '0']);
  assert.deepEqual(fingersOf(':8 0.4 2.3 3.2 2.1'), ['0', '1', '3', '2']);
  assert.deepEqual(fingersOf(':8 0.5 2.4 2.3 1.2 0.1'), ['0', '2', '3', '1', '0']);
  assert.deepEqual(fingersOf(':8 0.6 2.5 2.4 1.3 0.2 0.1'), ['0', '2', '3', '1', '0', '0']);
  assert.deepEqual(fingersOf(':8 0.5 2.4 2.3 2.2 0.1'), ['0', '1', '2', '3', '0']);
});

test('digitación: dedos escritos, acordes incompletos, slides y bends', () => {
  assert.deepEqual(fingersOf(':8 5.1 8.1 7.2{lf 2} 5.2 8.2'), ['1', '4', '1', '1', '4']);
  assert.deepEqual(fingersOf(':1 (3.1 0.2 0.3 0.4 2.5 3.6{lf 3})'), ['3+0+0+0+1+2']);
  assert.deepEqual(fingersOf(':1 (0.1 1.2{lf 2} 2.3{lf 3} 2.4 0.5)'), ['0+1+2+3+0']);
  assert.deepEqual(fingersOf(':8 7.3 5.3{sl} 12.3 10.2 13.2'), ['3', '1', '1', '1', '4']);
  assert.deepEqual(fingersOf(':8 5.3{sl} 7.3 8.3'), ['1', '1', '2']);
  assert.deepEqual(fingersOf(':8 2.3{sl} 4.3 0.1 4.3'), ['1', '1', '0', '1']);
  assert.deepEqual(fingersOf(':4 7.3{b (0 4)} 5.2 8.2{b (0 4)} 5.2'), ['3', '1', '3', '1']);
  assert.deepEqual(fingersOf(':4 15.2{b (0 4)} 15.1'), ['3', '3']);
});

test('digitación: el cambio de posición entra por la cuerda y CAGED no es 3 por cuerda', () => {
  const nps = fingersOf(':16 5.6 7.6 8.6 5.5 7.5 8.5 5.4 7.4 9.4 5.3 7.3 9.3 6.2 8.2 10.2 7.1 8.1 10.1');
  assert.deepEqual(nps.slice(12, 15), ['1', '2', '4']);
  const caged = fingersOf(':8 8.6 10.6 7.5 8.5 10.5 7.4 9.4 10.4 7.3 9.3 10.3 8.2 10.2 7.1 8.1 10.1');
  assert.deepEqual(caged.slice(0, 2), ['2', '4']);
  assert.deepEqual(caged.slice(11, 13), ['2', '4']);
});

test('púa: tresillos y fusas alternan, el legato slide no se ataca y el arpegio no es sweep', () => {
  assert.deepEqual(strokes(':8{tu 3} 5.1 7.1 8.1 5.1 7.1 8.1'), ['down', 'up', 'down', 'up', 'down', 'up']);
  assert.deepEqual(strokes(':32 5.1 7.1 8.1 7.1 5.1 7.1 8.1 7.1'), ['down', 'up', 'down', 'up', 'down', 'up', 'down', 'up']);
  assert.deepEqual(strokes(':8 5.3{sl} 7.3'), ['down', 'ligado']);
  assert.deepEqual(strokes(':8 5.3{ss} 7.3'), ['down', 'up']);
  assert.ok(!strokes(':16 3.5 2.4 0.3 1.2', 140).some((x) => x.startsWith('sweep')));
  assert.ok(!strokes(':8{tu 3} 7.5 7.4 7.3', 60).some((x) => x.startsWith('sweep')));
});

test('armónicos de púa y naturales se explican por separado', () => {
  const { song } = load(`${HEAD}:4 7.3{ph 12} 12.3{nh}`);
  assert.deepEqual(analyzeSong(song).techniques.map((t) => t.id).sort(), ['artificial', 'harmonic']);
});

test('digitación: líneas en una cuerda, melodías abiertas, cejilla parcial y vuelta tras el bend', () => {
  assert.deepEqual(fingersOf(':8 5.1 7.1 8.1 10.1 12.1'), ['1', '3', '4', '1', '3']);
  assert.deepEqual(fingersOf(':16 5.1 6.1 7.1 8.1 9.1 10.1 11.1 12.1'), ['1', '2', '3', '4', '1', '2', '3', '4']);
  const two = fingersOf(':8 3.5 5.5 7.5 8.5 10.5');
  assert.equal(two[0], '1');
  assert.deepEqual(two.slice(3), ['1', '3']);
  assert.deepEqual(fingersOf(':8 0.6 3.6 0.5 2.5 0.4 2.4 0.3 2.3 3.2 0.1'), ['0', '3', '0', '2', '0', '2', '0', '2', '3', '0']);
  assert.deepEqual(fingersOf(':4 0.6 0.6 3.6 5.6'), ['0', '0', '1', '3']);
  assert.deepEqual(fingersOf(':1 (1.1 1.2 2.3 3.4 3.5 1.6{lf 2})'), ['1+1+2+4+3+1']);
  assert.deepEqual(fingersOf(':1 (1.1 1.2 2.3 3.4 3.5{lf 4} 1.6)'), ['1+1+2+4+3+1']);
  assert.deepEqual(fingersOf(':1 (5.1 5.2 5.3 7.4 7.5{lf 4} 5.6)'), ['1+1+1+4+3+1']);
  assert.deepEqual(fingersOf(':8 8.2{b (0 4)} 5.2 6.2 5.2'), ['3', '1', '2', '1']);
  assert.deepEqual(fingersOf(':8 7.3{b (0 4)} 5.2 8.2 5.1 8.1{b (0 4)} 5.1 8.2 5.2 7.3 5.3 7.4'),
    ['3', '1', '4', '1', '3', '1', '4', '1', '3', '1', '3']);
});

test('la posición del reproductor y la línea de tiempo se convierten en ambos sentidos', () => {
  const song = { tempo: 120, bars: [{ beats: [0, 1] }], beats: [{ start: 0, dur: 1920 }, { start: 1920, dur: 1920 }] };
  const bar = (start) => ({ bar: 0, start, end: start + 3840, tempos: [] });
  const timeline = buildTimeline(song, [bar(0), bar(3840)]);
  assert.equal(tickToMs(timeline, 0), 0);
  assert.equal(tickToMs(timeline, 2880), 1500);
  assert.equal(tickToMs(timeline, 7680), 4000);
  assert.equal(msToTick(timeline, 3000), 5760);
});

const difficulty = (tex) => analyzeSong(load(`${HEAD}${tex}`).song).bars;
const has = (bar, id) => bar.reasons.some((r) => r.id === id);

test('dificultad: una línea que abarca 5 trastes cuenta como apertura y una de 4 no', () => {
  assert.equal(has(difficulty(':4 5.1 7.1 9.1 7.1')[0], 'stretch'), true);
  assert.equal(has(difficulty(':4 5.1 6.1 7.1 8.1')[0], 'stretch'), false);
});

test('dificultad: las notas ligadas no cuentan como ataque', () => {
  assert.equal(difficulty(':8 5.1 -.1 -.1 -.1 7.1 -.1 -.1 -.1')[0].nps, 1);
});

test('dificultad: síncopas y grupos irregulares', () => {
  assert.equal(has(difficulty(':8 5.1 :4 7.1 5.1 7.1 :8 5.1')[0], 'syncopation'), true);
  assert.equal(has(difficulty(':4 5.1 7.1 5.1 7.1')[0], 'syncopation'), false);
  assert.equal(has(difficulty(':16 5.1{tu 5} 6.1{tu 5} 7.1{tu 5} 8.1{tu 5} 7.1{tu 5} :4 5.1 5.1 5.1')[0], 'tuplet'), true);
  assert.equal(has(difficulty(':8 5.1{tu 3} 6.1{tu 3} 7.1{tu 3} :4 5.1 5.1 5.1')[0], 'tuplet'), false);
});

test('dificultad: una frase de 6 compases difíciles queda en un solo pasaje, con plan por bloques', () => {
  const run = ':16 5.1 6.1 7.1 8.1 5.1 6.1 7.1 8.1 5.1 6.1 7.1 8.1 5.1 6.1 7.1 8.1';
  const { hard } = analyzeSong(load(`${HEAD}${Array(6).fill(run).join(' | ')}`).song);
  assert.equal(hard.length, 1);
  assert.deepEqual([hard[0].from, hard[0].to], [0, 5]);
  assert.ok(hard[0].steps.some((s) => s.includes('bloques de dos compases')));
});

test('dificultad: el nivel de quien toca cambia qué pasa a la lista y el tempo de partida', () => {
  // Negras con una apertura: un solo motivo, poca puntuación.
  const easy = load(`${HEAD}:4 5.1 7.1 9.1 7.1`).song;
  assert.equal(analyzeSong(easy, { playerLevel: 'intermedio' }).hard.length, 1);
  assert.equal(analyzeSong(easy, { playerLevel: 'profesional' }).hard.length, 0);
  const run = load(`${HEAD}:16 5.1 6.1 7.1 8.1 5.1 6.1 7.1 8.1 5.1 6.1 7.1 8.1 5.1 6.1 7.1 8.1`).song;
  const start = (playerLevel) => analyzeSong(run, { playerLevel }).hard[0].startBpm;
  assert.ok(start('intermedio') < start('avanzado') && start('avanzado') < start('profesional'));
  assert.equal(analyzeSong(run).level, analyzeSong(run, { playerLevel: 'profesional' }).level);
});
