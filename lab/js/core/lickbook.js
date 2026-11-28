/**
 * Librería de licks de blues y rock, todos en La (tónica A) para que se
 * transpongan igual que los demás. Son frases propias escritas con el
 * vocabulario de cada estilo (caja de B.B. King, bends de Albert King,
 * Texas, Chicago, blues mayor, rock sureño, hard rock…), no transcripciones.
 *
 * Notación compacta, la misma que «Añade tu propio lick»:
 *   «cuerda:traste» (1 = la más aguda) + efectos opcionales
 *   b (bend de un tono) · b½ · b3 (tono y medio) · br (bend y release) ·
 *   pb (pre-bend) · pbr (pre-bend y release) · ~ (vibrato) · *n (dura n pasos)
 * scale: minor (blues menor + 9.ª), major (pentatónica mayor + ♭3) o mixed.
 */

const BOOK = [
  // ── Caja 1 de la pentatónica menor (trastes 5–8) ──
  ['lb-box1-climb', 'Caja 1: subida con bend', 'Blues-rock', 'minor', '4:5 4:7 3:5 3:7b*2 2:5 1:5*2'],
  ['lb-box1-triplets', 'Caja 1: tresillos que bajan', 'Rock', 'minor', '1:8 1:5 2:8 2:8 2:5 3:7 3:7 3:5 4:7*3', 3],
  ['lb-blue-g', 'Nota azul en la 3.ª cuerda', 'Blues', 'minor', '3:5 3:7 3:8 3:7 3:5 4:7*2'],
  ['lb-blue-a', 'Blues en la 5.ª cuerda', 'Blues', 'minor', '5:5 5:6 5:7 4:5 4:7*2 5:7 6:5*2'],
  ['lb-repeat-bend', 'Bend repetido', 'Rock', 'minor', '3:7b 2:5 3:7b 2:5 3:7b 2:5 1:5*2'],
  ['lb-bend-fall', 'Bend y release, y caída', 'Blues', 'minor', '2:8br*2 2:5 3:7 3:5 4:7*2'],
  ['lb-unison-top', 'Unísono en la 1.ª cuerda', 'Rock', 'minor', '2:10b 1:7 2:10b 1:7 1:5*2'],
  ['lb-pulloff-e', 'Ligados en la 1.ª cuerda', 'Rock', 'minor', '1:8 1:5 2:8 1:5 1:8 1:5 2:8 1:5 2:8 2:5 3:7 2:5 3:7*4', 4],
  ['lb-blues-ladder', 'Escalera de blues', 'Blues-rock', 'minor', '6:5 6:8 5:5 5:6 5:7 4:5 4:7 3:5 3:7*2'],
  ['lb-cry', 'Pre-bend que llora', 'Slow blues', 'minor', '2:8pbr*2 2:5 3:7*2 3:5 4:7*3'],
  ['lb-minor-major', '♭3 que sube a la 3', 'Blues', 'mixed', '3:5b½*2 3:7 2:5 3:6 4:7*2'],
  ['lb-turn-end', 'Final de turnaround', 'Blues', 'mixed', '1:5*2 2:8 2:5 3:6 3:5 4:7*3', 3],
  ['lb-box1-updown', 'Caja 1: arriba y abajo', 'Rock', 'minor', '4:5 4:7 3:5 3:7 2:5 2:8 1:5 1:8 1:5 2:8 2:5 3:7 3:5 4:7*4', 4],
  ['lb-root-vib', 'Vibrato en la tónica', 'Blues', 'minor', '3:7 3:5 4:7~*4'],
  ['lb-70s-bend', 'Bend setentero en la 1.ª', 'Hard rock', 'minor', '1:8b*2 1:5 2:8 2:5 1:5*2'],
  ['lb-16th-loop', 'Bucle en semicorcheas', 'Hard rock', 'minor', '1:5 2:8 2:5 2:8 1:5 2:8 2:5 2:8 1:5 2:8 2:5 2:8 1:5*4', 4],
  ['lb-call-low', 'Llamada en la 4.ª cuerda', 'Blues', 'minor', '4:5 4:7 5:5 5:7 6:5*2 6:8 6:5*2'],
  ['lb-step-bend', 'Bend escalonado', 'Rock', 'minor', '3:7b½ 3:7b 2:5*2 1:5*2'],
  ['lb-bend-drone', 'Bend con nota fija', 'Rock', 'minor', '3:7b 2:5 1:5 3:7b 2:5 1:5 2:8 2:5*2'],
  ['lb-rake-down', 'Bajada por la caja 1', 'Blues', 'minor', '1:8 1:5 2:8 2:5 3:7 3:5 4:7 4:5 5:7*2'],

  // ── Caja de B.B. King (la tónica en la 2.ª cuerda, traste 10) ──
  ['lb-bb-box-1', 'Caja de B.B.: el bend al 3', 'Blues', 'mixed', '2:12b*2 2:10 1:10 2:10 2:12 2:10*3'],
  ['lb-bb-box-2', 'Caja de B.B.: bend en la 1.ª', 'Blues', 'minor', '1:10b*2 1:10 2:10 2:13 2:10*2 3:12 2:10*2'],
  ['lb-bb-vib', 'Caja de B.B.: vibrato en la tónica', 'Slow blues', 'minor', '2:13 2:10 1:10 1:12 1:10 2:10~*4'],
  ['lb-bb-ninth', 'Caja de B.B.: la 9.ª', 'Blues', 'minor', '2:12b½*2 2:10 1:10 2:12 2:10~*3'],
  ['lb-bb-major', 'Caja de B.B.: subida mayor', 'Blues', 'mixed', '2:10 2:12 1:9 1:10 1:12 1:10 2:12 2:10~*3'],
  ['lb-bb-short', 'Caja de B.B.: frase corta', 'Blues', 'minor', '1:10 2:13 2:10 1:10b*2 2:10*2'],
  ['lb-bb-answer', 'Caja de B.B.: respuesta', 'Slow blues', 'mixed', '2:10 3:12 3:11 3:9 4:12*2'],

  // ── Caja de Albert King (trastes 12–17) ──
  ['lb-albert-2nd', 'Albert: bend en la 2.ª cuerda', 'Blues', 'minor', '2:15b*2 1:17 2:15 3:14*2 3:12 3:14~*2'],
  ['lb-albert-step', 'Albert: tono y medio', 'Blues', 'minor', '3:14b3*2 2:13 3:14 3:12 3:14~*3'],
  ['lb-albert-1st', 'Albert: bend en la 1.ª cuerda', 'Blues', 'minor', '1:15b*2 1:17 1:15 2:17 2:15*2 3:14*2'],
  ['lb-albert-down', 'Albert: bend que baja', 'Blues', 'minor', '2:15pbr*2 2:13 3:14 3:12 4:14*2'],
  ['lb-albert-repeat', 'Albert: bend repetido', 'Blues', 'minor', '2:15b 1:15 2:15b 1:15 2:15b 1:17 3:14*2'],
  ['lb-albert-half', 'Albert: medio tono', 'Blues', 'mixed', '2:13b½*2 2:15 1:15 1:17 2:17~*3'],

  // ── Texas (al estilo de SRV y compañía) ──
  ['lb-tx-triplets', 'Texas: tresillos con bend', 'Texas blues', 'minor', '2:8b 1:5 1:5 2:8b 1:5 1:5 2:8 2:5 3:7*3', 3],
  ['lb-box2-root', 'Caja 2: tónica en la 2.ª cuerda', 'Blues-rock', 'minor', '3:7 3:9 2:8 2:10b*2 2:8 3:9 3:7*2'],
  ['lb-box2-ladder', 'Caja 2: escalera', 'Rock', 'minor', '5:7 5:10 4:7 4:10 3:7 3:9 2:8 2:10 1:8 1:10 1:8 2:10 2:8 3:9 3:7*2', 4],
  ['lb-tx-double', 'Texas: doble bend en la 1.ª', 'Texas blues', 'minor', '1:8b 1:8b 1:5 2:8 2:5 3:7b*2 3:5'],
  ['lb-tx-shuffle', 'Texas: shuffle en la tónica', 'Texas blues', 'minor', '5:7 4:5 4:7 4:5 5:7 5:5 6:5*3', 3],
  ['lb-tx-low-bend', 'Texas: bend en la 4.ª cuerda', 'Texas blues', 'minor', '4:7b*2 4:5 5:7 5:5 6:8 6:5*2'],
  ['lb-tx-fast', 'Texas: bajada rápida', 'Texas blues', 'minor', '1:5 2:8 2:5 3:7 2:5 3:7 3:5 4:7 3:5 4:7 4:5 5:7 6:5*4', 4],

  // ── Chicago y Freddie King ──
  ['lb-freddie-high', 'Freddie: bend arriba', 'Blues', 'minor', '1:10b*2 1:8 2:10 1:8 2:10 2:8 3:9*2'],
  ['lb-freddie-root', 'Freddie: tónica en lo alto', 'Blues', 'minor', '1:17*2 1:15 2:17 2:15 1:15 2:17 3:14*2'],
  ['lb-chi-harp', 'Chicago: frase de armónica', 'Chicago blues', 'minor', '3:8 3:7 3:5 4:7 4:5 4:7*2'],
  ['lb-chi-home', 'Chicago: vuelta a casa', 'Chicago blues', 'minor', '2:5 2:8 2:5 3:7 3:5 4:7~*3'],
  ['lb-chi-b5', 'Chicago: ♭5 cromático', 'Chicago blues', 'minor', '5:5 5:6 5:7 4:5 4:7 3:5 3:7 3:8 3:7*2'],
  ['lb-chi-one-string', 'Chicago: por una sola cuerda', 'Chicago blues', 'minor', '3:7 3:9 3:12 3:14*2 3:12 3:9*2', 2, true],

  // ── Blues mayor y mezcla mayor-menor ──
  ['lb-maj-bend', 'Mayor: bend al 3', 'Blues mayor', 'major', '3:4b*2 2:5 1:5 2:5 2:2 3:2*2'],
  ['lb-maj-ladder', 'Mayor: escalera', 'Blues mayor', 'major', '6:5 5:2 5:4 4:2 4:4 3:2 3:4 2:2 2:5 1:2 1:5*2'],
  ['lb-maj-blue3', 'Mayor: ♭3 hacia la 3', 'Blues mayor', 'mixed', '3:5 3:6 2:5 3:6 4:7*2'],
  ['lb-maj-high-g', 'Mayor arriba: bend en la 3.ª', 'Blues mayor', 'major', '3:16b*2 2:14 2:17 2:14 3:14 4:16*2'],
  ['lb-maj-high-b', 'Mayor arriba: bend en la 2.ª', 'Blues mayor', 'major', '2:17b*2 1:14 1:17 2:17 2:14 3:16*2'],
  ['lb-south-top', 'Sureño: mayor en lo alto', 'Rock sureño', 'major', '1:14 1:17 2:17 1:17 1:14 2:17 2:14 3:16*2'],
  ['lb-mixo', 'Mixolidio rockero', 'Rock', 'mixed', '3:2 3:4 4:2 4:4 4:5 3:2 4:5 4:4 4:2*2'],
  ['lb-mix-mm', 'Mezcla mayor-menor', 'Blues', 'mixed', '2:5 1:5 2:5 2:2 3:5 3:6 2:5*2'],
  ['lb-country-bend', 'Country-blues: bend mayor', 'Blues mayor', 'major', '3:4b 2:2 3:4b 2:2 3:4 3:2 4:4*2'],
  ['lb-maj-call', 'Mayor: llamada', 'Blues mayor', 'major', '2:5 2:2 3:4 3:2 4:4 4:2 5:4 5:2 6:5*2'],
  ['lb-tbone', 'Al estilo de T-Bone: 6.ª y 9.ª', 'Blues', 'mixed', '2:5 2:7 1:5 2:7 2:5 3:7 3:6 4:7*2'],
  ['lb-jump', 'Jump blues', 'Blues', 'mixed', '3:6 3:7 2:5 3:6 3:7 2:5 1:5*3', 3],

  // ── Rock y hard rock ──
  ['lb-rock-bendpull', 'Rock clásico: bend y ligado', 'Rock', 'minor', '3:7b*2 2:5 2:8 2:5 3:7 3:5*2'],
  ['lb-hr-triplets', 'Hard rock: tresillos en la 1.ª', 'Hard rock', 'minor', '1:8 1:5 2:8 1:8 1:5 2:8 1:8 1:5 2:8 1:5*3', 3],
  ['lb-box5', 'Caja 5 (trastes 2–5)', 'Rock', 'minor', '6:3 6:5 5:3 5:5 4:2 4:5 3:2 3:5 2:3b*2'],
  ['lb-box3', 'Caja 3 (trastes 9–13)', 'Rock', 'minor', '5:10 5:12 4:10 4:12 3:9 3:12 2:10 2:13 1:10 1:10b*2'],
  ['lb-box4', 'Caja 4 (trastes 12–15)', 'Rock', 'minor', '1:15 1:12 2:15 2:13 3:14 3:12 4:14 4:12*2'],
  ['lb-hr-hold', 'Hard rock: bend sostenido', 'Hard rock', 'minor', '2:15b*4 1:17 1:15 2:17~*3'],
  ['lb-hr-loop-high', 'Hard rock: bucle arriba', 'Hard rock', 'minor', '1:17 1:15 2:17 1:15 1:17 1:15 2:17 1:15 1:17 1:15 2:17 1:15 2:17*4', 4],
  ['lb-south-bend', 'Sureño: bend en la caja 4', 'Rock sureño', 'minor', '3:14b 2:15 1:17 2:15 3:14b 2:15 1:17*2'],
  ['lb-rock-run', 'Rock: carrera por el mástil', 'Rock', 'minor', '6:5 6:8 6:10 5:7 5:10 5:12 4:10 4:12 4:14 3:12 3:14*2', 4, true],
  ['lb-rock-octaves', 'Rock: subida en octavas', 'Rock', 'minor', '1:5 3:2 1:8 3:5 1:10 3:7 1:12 3:9*2', 2, true],
  ['lb-rock-pedal', 'Rock: pedal en la 1.ª cuerda', 'Rock', 'minor', '2:8 1:5 2:5 1:5 2:8 1:5 2:5 1:5 3:7 1:5 3:5 1:5 4:7*4', 4],
  ['lb-rock-low', 'Rock: blues en la 6.ª cuerda', 'Rock', 'minor', '6:5 6:8 5:5 5:6 5:7 6:8 6:5 6:3 6:5*2'],
  ['lb-rock-low-riff', 'Rock: respuesta grave', 'Rock', 'minor', '5:7 5:5 6:8 6:5 5:7 5:5 6:8 6:5 6:3 6:5*4', 4],
  ['lb-hr-box4-pull', 'Hard rock: ligados en la caja 4', 'Hard rock', 'minor', '1:15 1:12 2:15 1:12 1:15 1:12 2:15 1:12 2:15 2:13 3:14 3:12 3:14*4', 4],
  ['lb-rock-top-bend', 'Rock: bend a la tónica en la 1.ª', 'Rock', 'minor', '1:15b*2 1:17 1:15b*2 1:12 2:15*2'],
  ['lb-long-vib', 'Final con vibrato largo', 'Slow blues', 'minor', '3:7b*2 3:5 4:7~*4'],
  ['lb-rock-hammer', 'Rock: ligados en la 3.ª cuerda', 'Rock', 'minor', '3:5 3:7 2:5 3:7 3:5 3:7 2:5 3:7 4:5 4:7 3:5 4:7 4:5*4', 4],

  // ── Slow blues ──
  ['lb-slow-climb', 'Slow: subida lenta', 'Slow blues', 'minor', '4:7 3:5 3:7b*3 3:5 4:7~*3'],
  ['lb-slow-big', 'Slow: tono y medio desde la ♭3', 'Slow blues', 'minor', '1:8b3*3 1:5 2:8 2:5~*3'],
  ['lb-slow-question', 'Slow: pregunta', 'Slow blues', 'minor', '2:8b*2 2:8 2:5 3:7 3:5 3:7~*4'],
  ['lb-slow-answer', 'Slow: respuesta', 'Slow blues', 'minor', '1:5 2:8 2:5 3:7 3:8 3:7 3:5 4:7~*4'],
  ['lb-slow-ninth', 'Slow: la 9.ª y la tónica', 'Slow blues', 'minor', '4:7 4:9 3:7 4:9 4:7~*4'],
  ['lb-slow-b5', 'Slow: escalera con ♭5', 'Slow blues', 'minor', '3:5 3:7 3:8 3:7 3:5 4:7 4:5 5:7 5:6 5:5 6:5*3'],

  // ── Pop-rock, gospel, funk, rock and roll ──
  ['lb-pop-hook', 'Pop-rock: gancho mayor', 'Pop-rock', 'major', '2:5 2:2 3:4 3:2 3:4 2:2 2:5*2'],
  ['lb-gospel', 'Gospel: la 6.ª mayor', 'Blues mayor', 'major', '1:5 1:2 2:5 1:2 1:5 1:2 2:5 2:2 3:2*2'],
  ['lb-funk-ninth', 'Funk-blues: semicorcheas con la 9.ª', 'Funk-blues', 'minor', '3:7 3:5 4:7 3:5 3:7 3:5 4:7 3:5 4:9 4:7*4', 4],
  ['lb-rnr-repeat', 'Rock and roll: notas repetidas', 'Rock and roll', 'mixed', '2:5 2:5 2:5 3:6 3:6 3:6 3:5 3:5 3:5 4:7*3', 3],
  ['lb-rnr-bend', 'Rock and roll: bend a la tónica', 'Rock and roll', 'mixed', '2:8b 1:5 2:8b 1:5 2:8b 1:5 2:5 3:6 4:7*2'],
  ['lb-turn-major', 'Turnaround mayor', 'Blues', 'mixed', '1:5 2:5 3:6 2:5 3:5 2:5 3:4 4:7*3', 3],

  // ── Rock sureño ──
  ['lb-south-g-bend', 'Sureño: bend en la 3.ª cuerda', 'Rock sureño', 'major', '3:14b*2 2:14 1:14 1:17 2:17 2:14*2'],
  ['lb-south-arp', 'Sureño: arpegio mayor', 'Rock sureño', 'major', '4:14 3:14 2:14 1:17 2:14 3:14 4:14*3', 3],
  ['lb-south-b-bend', 'Sureño: bend en la 2.ª cuerda', 'Rock sureño', 'major', '2:17b 1:17 2:17b 1:17 2:14 3:14*2'],
  ['lb-south-slow', 'Sureño: bend lento y subida', 'Rock sureño', 'minor', '3:7b*4 2:5 2:8 2:10 1:8 1:10*2'],

  // ── Más blues ──
  ['lb-ninth-top', 'Frase con la 9.ª arriba', 'Blues-rock', 'minor', '3:7 2:8 1:7 1:5 2:8 2:5~*2'],
  ['lb-two-bends', 'Dos bends: 2.ª y 1.ª cuerda', 'Blues', 'minor', '2:8b*2 2:8 2:5 1:5 1:8b*2 1:5 2:8~*2'],
  ['lb-answer-a', 'Respuesta en la 5.ª cuerda', 'Blues', 'minor', '5:7 5:5 6:8 6:7 6:5 6:8 6:5*2'],
  ['lb-low-end', 'Final en la tónica grave', 'Blues', 'minor', '4:7 4:5 5:7 5:6 5:5 5:3 6:5*3'],
];

const FX = { b: [0, 2], 'b½': [0, 1], b3: [0, 3], br: [0, 2, 0], pb: [2], pbr: [2, 0] };

/** «2:8b~*2» → [1, 8, 2, { bend: [0, 2], vib: true }] */
export function parseLickToken(token) {
  const m = token.match(/^([1-6]):(\d{1,2})(pbr|pb|br|b½|b3|b)?(~)?(?:\*(\d+))?$/);
  if (!m) throw new Error(`Nota de lick no válida: ${token}`);
  const fx = {};
  if (m[3]) fx.bend = FX[m[3]];
  if (m[4]) fx.vib = true;
  const d = m[5] ? Number(m[5]) : 1;
  return Object.keys(fx).length ? [Number(m[1]) - 1, Number(m[2]), d, fx] : (d === 1 ? [Number(m[1]) - 1, Number(m[2])] : [Number(m[1]) - 1, Number(m[2]), d]);
}

export const LICK_BOOK = BOOK.map(([id, name, style, scale, text, subdivision = 2, shift = false]) => ({
  id, name, style, scale, rootPc: 9, subdivision, shift,
  notes: text.split(/\s+/).map(parseLickToken),
}));
