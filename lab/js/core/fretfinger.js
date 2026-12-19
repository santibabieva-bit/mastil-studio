/**
 * Digitación de una línea de guitarra: elige la secuencia completa de dedos
 * (programación dinámica) con un dedo por traste como referencia. Sin DOM.
 */

/** Coste de repetir dedo al pasar a otra cuerda en el mismo traste (cejilla). */
const BARRE = [0, 0.5, 3, 1, 24];

/** Trastes que abarca cada pareja de dedos sin soltar la nota de partida. */
const REACH = { 12: 2, 13: 4, 14: 4, 23: 1, 24: 2, 34: 1 };

/** ¿Se puede ligar (hammer-on o pull-off) de una nota a la otra? */
export function slurs(prev, n, link) {
  const rise = link === 'H' ? 1 : -1;
  const pair = [prev.finger, n.finger].sort().join('');
  // Desde o hacia una cuerda al aire no hay pareja de dedos que respetar.
  if (!prev.f || !n.f) return true;
  return (n.finger - prev.finger) * rise > 0 && Math.abs(n.f - prev.f) <= REACH[pair];
}

function transition(prev, n, from, to, link) {
  if (link === 'S') return from === to ? 0 : null;
  const move = n.f - prev.f;
  const change = to - from;
  // Dos trastes distintos nunca con el mismo dedo, salvo deslizando.
  if (move && !change) return null;
  // La posición estimada del índice es traste − dedo + 1. Mover la mano cuesta
  // sobre todo por hacerlo: mejor un cambio claro que arrastrarla nota a nota.
  const shift = Math.abs(move - change);
  let cost = shift ? 3 + shift : 0;
  // Cruzar dedos (subir de traste bajando de dedo) solo vale como cambio de
  // posición claro: del meñique al índice, no del anular al medio.
  if (move * change < 0) cost += 2 + (3 - Math.abs(change)) * 3;
  // Anular y meñique no abren un tono.
  if (Math.abs(move) >= 2 && from + to === 7) cost += 10;
  if (!move && prev.s === n.s && change) cost += 6;
  if (!move && prev.s !== n.s && !change) cost += BARRE[to];
  // Un ligado necesita que el segundo dedo quede del lado hacia el que va.
  if ((link === 'H' || link === 'P') && !slurs({ ...prev, finger: from }, { ...n, finger: to }, link)) cost += 12;
  return cost;
}

/**
 * Escribe `finger` en cada nota (0 al aire). `n.finger` de entrada es solo la
 * preferencia según la forma.
 * @param {{s:number, f:number, finger?:number}[]} notes en orden de ejecución
 * @param {(i:number) => 'S'|'H'|'P'|null} linkOf cómo se llega a la nota i
 * @param {(n:object, finger:number) => number} [extra] coste propio de cada ejercicio
 */
export function assignFingers(notes, linkOf, extra = () => 0) {
  const fretted = notes.map((n, i) => ({ n, i })).filter(({ n }) => n.f > 0);
  const paths = [];
  let costs = [0, 0, 0, 0];
  for (const [k, { n, i }] of fretted.entries()) {
    const prev = fretted[k - 1];
    // Una cuerda al aire por medio rompe el slide o el ligado.
    const link = prev && prev.i === i - 1 ? linkOf(i) : null;
    const parents = [];
    costs = [1, 2, 3, 4].map((finger, j) => {
      let best = prev ? Infinity : 0;
      for (let from = 0; prev && from < 4; from += 1) {
        const step = transition(prev.n, n, from + 1, finger, link);
        if (step != null && costs[from] + step < best) { best = costs[from] + step; parents[j] = from; }
      }
      return best + Math.abs(finger - (n.finger || finger)) * 0.5 + Math.max(0, finger - n.f) * 5 + extra(n, finger);
    });
    paths.push(parents);
  }
  let index = costs.indexOf(Math.min(...costs));
  for (let k = fretted.length - 1; k >= 0; k -= 1) {
    fretted[k].n.finger = index + 1;
    index = paths[k][index];
  }
  for (const n of notes) if (!n.f) n.finger = 0;
  return notes;
}
