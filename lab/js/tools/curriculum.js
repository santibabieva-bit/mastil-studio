/**
 * Ruta de aprendizaje: cinco niveles con puertas medibles. Convierte las
 * herramientas sueltas del Lab en un camino con el siguiente objetivo claro.
 */

import { curriculumStatus } from '../core/curriculum.js';
import { collectProgress } from '../core/profile.js';
import { checkAnswer, makeQuestion } from '../core/quiz.js';
import { button, clear, h } from '../ui/dom.js';
import { header } from './common.js';

function mount(root, ctx) {
  const body = h('div', { class: 'stack' });

  function toggleManual(id) {
    const m = ctx.storage.get('curriculum-manual', {});
    m[id] = !m[id];
    ctx.storage.set('curriculum-manual', m);
    render();
  }

  function compRow(c) {
    return h('div', { class: 'stack', style: 'padding:8px 0;border-top:1px solid var(--line,#e5dfd2)' },
      h('div', { class: 'row row--between' },
        h('strong', {}, `${c.done ? '✅' : '⬜'} ${c.label}`),
        h('span', { class: 'row' },
          c.criterion.type === 'manual' ? button(c.done ? '↺ Desmarcar' : '✓ Me sale', { variant: 'ghost', onClick: () => toggleManual(c.id) }) : null,
          button('Practicar', { variant: c.done ? 'ghost' : 'outline', onClick: () => ctx.go(c.tool, c.params) }),
        ),
      ),
      h('div', { class: 'progress' }, h('i', { style: `width:${Math.round(c.value * 100)}%` })),
      h('p', { class: 'hint', style: 'margin:0' }, `${c.text} — ${c.how}`),
    );
  }

  const TEST_SIZE = 8;
  let test = null;

  function unlockedLevel() {
    return Math.max(0, Number(ctx.storage.get('curriculum-unlocked', 0)) || 0);
  }

  function diagnosticPanel() {
    const unlocked = unlockedLevel();
    return h('section', { class: 'panel stack' },
      h('div', { class: 'row row--between' },
        h('div', {},
          h('span', { class: 'kicker' }, 'Test de nivel'),
          h('h2', { style: 'margin:0' }, unlocked >= 3 ? 'Nivel 3 desbloqueado' : '¿Ya sabes lo básico?')),
        button(unlocked ? 'Repetir test' : 'Hacer el test', { variant: 'accent', onClick: () => startTest() })),
      h('p', { class: 'hint' }, unlocked >= 3
        ? 'Puedes entrar directamente en los niveles 2 y 3. Las competencias siguen ahí para que veas qué te falta.'
        : `${TEST_SIZE} preguntas de notas, intervalos, acordes y romanos. Con 5 aciertos abres el nivel 2; con 7, el nivel 3. No sustituye a las competencias, solo te deja entrar antes.`));
  }

  function startTest() {
    test = {
      questions: Array.from({ length: TEST_SIZE }, () => makeQuestion({
        topics: ['fretNote', 'interval', 'chordInKey', 'roman'],
        level: 'intermediate',
      })),
      index: 0,
      right: 0,
    };
    renderTest();
  }

  function renderTest() {
    clear(body);
    if (!test) { render(); return; }
    if (test.index >= test.questions.length) { finishTest(); return; }
    const q = test.questions[test.index];
    const options = h('div', { class: 'diagnostic-options' });
    for (const option of q.options ?? []) {
      options.append(button(option.label, {
        variant: 'outline',
        onClick: () => {
          if (checkAnswer(q, option.value)) test.right += 1;
          test.index += 1;
          renderTest();
        },
      }));
    }
    body.append(
      h('section', { class: 'panel stack' },
        h('div', { class: 'row row--between' },
          h('span', { class: 'pill' }, `Pregunta ${test.index + 1}/${TEST_SIZE}`),
          h('span', { class: 'hint' }, `${test.right} aciertos`)),
        h('div', { class: 'progress' }, h('i', { style: `width:${(test.index / TEST_SIZE) * 100}%` })),
        h('h2', { style: 'margin:8px 0 0' }, q.prompt),
        options),
    );
  }

  function finishTest() {
    const right = test.right;
    const previous = unlockedLevel();
    const target = right >= 7 ? 3 : right >= 5 ? 2 : previous;
    if (target > previous) ctx.storage.set('curriculum-unlocked', target);
    clear(body);
    test = null;
    body.append(
      h('section', { class: 'panel stack' },
        h('h2', {}, `${right}/${TEST_SIZE} aciertos`),
        h('p', { class: `feedback ${right >= 5 ? 'ok' : ''}` }, target > previous
          ? `Nivel ${target} desbloqueado. Ya puedes practicar sus competencias.`
          : right >= 5
            ? 'El nivel ya estaba desbloqueado; usa el test para comprobar que sigues fino.'
            : 'Con 5 aciertos abres el nivel 2. Repasa las notas del mástil y los intervalos y vuelve a probar.'),
        h('div', { class: 'row' },
          button('Volver a la ruta', { variant: 'accent', onClick: () => render() }),
          button('Repetir test', { variant: 'outline', onClick: () => startTest() }))),
    );
  }

  function render() {
    clear(body);
    const st = curriculumStatus(collectProgress(ctx));
    body.append(
      diagnosticPanel(),
      h('section', { class: 'panel stack' },
        h('h2', {}, `Estás en: ${st.current.title}`),
        h('p', { class: 'hint' }, st.current.goal),
        h('div', { class: 'progress' }, h('i', { style: `width:${Math.round(st.overall * 100)}%` })),
        h('p', { class: 'hint' }, `Ruta completa: ${Math.round(st.overall * 100)} %`),
        st.next
          ? h('div', { class: 'row' },
            h('p', { class: 'feedback', style: 'margin:0' }, `Siguiente objetivo: ${st.next.label}. ${st.next.text}`),
            button('Empezar ahora', { variant: 'accent', onClick: () => ctx.go(st.next.tool, st.next.params) }),
            button('Rutina de hoy', { variant: 'outline', onClick: () => ctx.go('routine', { path: 1 }) }),
          )
          : h('p', { class: 'feedback ok' }, '¡Has completado toda la ruta!'),
      ),
    );
    for (const lv of st.levels) {
      body.append(h('section', { class: 'panel stack', style: lv.unlocked ? '' : 'opacity:.55' },
        h('div', { class: 'row row--between' },
          h('h2', { style: 'margin:0' }, lv.title),
          h('span', { class: 'pill' }, lv.unlocked ? `${lv.done}/${lv.competencies.length}` : '🔒 Se abre con el nivel anterior'),
        ),
        h('p', { class: 'hint' }, lv.goal),
        ...lv.competencies.map(compRow),
      ));
    }
  }

  root.append(
    header('Practicar', 'Ruta de aprendizaje', 'Cinco niveles con puertas medibles: de conocer el mástil a improvisar con voces guía. La app lee lo que has practicado y te dice qué toca ahora. Una puerta se abre cuando tienes todas las competencias del nivel menos una.'),
    body,
    h('p', { class: 'hint' }, 'Los criterios medidos por micrófono o MIDI no se han probado con todas las guitarras: en las competencias manuales puedes confirmar tú mismo que te salen con soltura.'),
  );
  render();
}

export default {
  id: 'curriculum',
  title: 'Ruta de aprendizaje',
  group: 'practice',
  icon: '🧭',
  summary: 'Cinco niveles con puertas medibles y el siguiente objetivo, según lo que ya has practicado.',
  isNew: true,
  mount,
};
