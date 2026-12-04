/** Economy picking: ejercicios base y patrones avanzados de Rick Graham (Guitar Pro) con partitura, tab y reproducción. */

import { button, h, select } from '../ui/dom.js';
import { createScore, scoreToolbar } from '../ui/score.js';
import { header } from './common.js';

/**
 * Ejemplos en `lab/assets/economy/` (numeración original del curso). Son material de pago:
 * la carpeta está en .gitignore y el service worker los guarda al abrirlos por primera vez.
 */
export const ECONOMY_EXAMPLES = [
  // Foundation Exercises: ejercicios 1-15 (ex01.gpx…).
  ...Array.from({ length: 15 }, (_, i) => {
    const n = 1 + i;
    const nn = String(n).padStart(2, '0');
    return { id: `ex${n}`, n, label: `Base · ejercicio ${n}`, file: `./assets/economy/ex${nn}.gpx` };
  }),
  // Advanced Patterns: ejemplos 16-30 (example16.gpx…).
  ...Array.from({ length: 15 }, (_, i) => {
    const n = 16 + i;
    return { id: `ex${n}`, n, label: `Patrón avanzado · ejemplo ${n}`, file: `./assets/economy/example${n}.gpx` };
  }),
];

function mount(root, ctx) {
  const saved = ctx.params.ex ?? ctx.storage.get('economy-ex', ECONOMY_EXAMPLES[0].id);
  let index = Math.max(0, ECONOMY_EXAMPLES.findIndex((e) => e.id === saved));

  const stage = h('div');
  const info = h('p', { class: 'hint', 'aria-live': 'polite' });
  const score = createScore(stage, {
    // El mástil enseña sólo las notas del Guitar Pro, sin rellenar la escala detectada.
    backdrop: () => ({ mode: 'notes' }),
    onPlaying: (on) => ctx.engine.notePlaying('economy', on),
    onLoaded: (sc) => {
      const bars = sc.tracks?.[0]?.staves?.[0]?.bars?.length ?? 0;
      info.textContent = `${ECONOMY_EXAMPLES[index].label} · ${bars} ${bars === 1 ? 'compás' : 'compases'} · ${Math.round(sc.tempo)} bpm`;
    },
  });
  ctx.onCleanup(() => score.destroy());

  const picker = select(
    ECONOMY_EXAMPLES.map((e, i) => ({ value: i, label: e.label })),
    index,
    (v) => show(Number(v)),
    { 'aria-label': 'Ejemplo', style: 'width:auto;min-width:240px' },
  );
  const prev = button('◀ Anterior', { variant: 'outline', onClick: () => show(index - 1) });
  const next = button('Siguiente ▶', { variant: 'outline', onClick: () => show(index + 1) });

  let token = 0;
  async function show(i) {
    index = Math.min(ECONOMY_EXAMPLES.length - 1, Math.max(0, i));
    const ex = ECONOMY_EXAMPLES[index];
    picker.value = String(index);
    prev.disabled = index === 0;
    next.disabled = index === ECONOMY_EXAMPLES.length - 1;
    ctx.storage.set('economy-ex', ex.id);
    info.textContent = `Cargando ${ex.label}…`;
    const mine = ++token;
    try {
      const res = await fetch(new URL(ex.file, document.baseURI));
      if (res.status === 404) throw new Error('falta el archivo: copia los .gpx del curso en lab/assets/economy/');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      if (mine !== token) return;
      await score.stop();
      await score.loadFile(buf);
    } catch (err) {
      if (mine === token) info.textContent = `No se pudo abrir ${ex.file} (${err.message})`;
    }
  }

  root.append(
    header('Practicar', 'Economy picking', 'Economy picking de Rick Graham: ejercicios base (1–15) y patrones avanzados (16–30). Púa en la misma dirección al cambiar de cuerda, sin saltarse ningún golpe. Empieza lento con metrónomo y súbelo poco a poco.'),
    h('section', { class: 'panel stack' },
      h('div', { class: 'row' }, prev, picker, next),
      info,
      scoreToolbar(score, { layout: true }),
      stage,
    ),
  );
  show(index);
}

export default {
  id: 'economy',
  title: 'Economy picking',
  group: 'practice',
  icon: '⇅',
  summary: 'Ejercicios base y patrones avanzados de economy picking de Rick Graham en Guitar Pro, con partitura, tab y reproducción.',
  isNew: true,
  mount,
};
