import { button, h, select, toggle } from '../ui/dom.js';
import { header } from './common.js';
import { createScore, scoreToolbar } from '../ui/score.js';

const levels = ['Principiante', 'Intermedio', 'Avanzado'];
const title = 'Rock Attitude · Al Joseph';
export const units = [4, 5, 3].flatMap((count, level) => {
  const list = [];
  function add(id, name, sheet = 'png', audio = []) {
    const base = './assets/rock-attitude/' + (level + 1) + '-';
    const stem = base + id;
    list.push({ level, name, id: level + '-' + id, video: stem + '.mp4',
      tex: sheet === 'png' ? stem + '.alphatex' : null,
      sheet: (id.startsWith('solo') ? base + 'solo' : stem) + '.' + sheet,
      audio: audio.map(([label, suffix]) => ({ label, src: stem + suffix + '.mp3' })) });
  }
  const tracks = [['Con guitarra', ''], ['Acompañamiento', '-backing']];
  for (let n = 1; n <= count; n++) add('lesson-' + n, 'Lección ' + n, level === 2 && n <= 2 ? 'pdf' : 'png');
  for (let n = 1; n <= 10; n++) add('lick-' + n, 'Lick ' + n, 'png', tracks);
  // En el primer nivel, la segunda pista coincide con la interpretación del vídeo.
  add('solo', 'Solo completo', 'pdf', level ? tracks : [['Con guitarra', '-alt'], ['Acompañamiento', '']]);
  add('solo-breakdown', 'Solo paso a paso', 'pdf');
  return list;
});

function mount(root, ctx) {
  const saved = ctx.storage.get('rock-attitude', {});
  const done = new Set(saved.done);
  let index = Math.max(0, units.findIndex(u => u.id === saved.unit));
  let speed = 1, loop = false;
  const panel = h('section', { class: 'panel stack' });
  root.append(header('Practicar · JTC Masterclass', title, 'Tres niveles · 12 lecciones · 30 licks · 3 solos con explicación'), panel);
  const players = () => panel.querySelectorAll('video,audio');
  const stop = () => players().forEach(p => p.pause());
  const practice = h('div', { class: 'stack' });
  const stage = h('div');
  const status = h('p', { class: 'hint', role: 'status' });
  let score, request, toolbar;
  function reset() {
    stop();
    request?.abort();
    score?.stop();
    practice.replaceChildren();
  }
  ctx.onCleanup(() => { reset(); score?.destroy(); });

  async function loadPractice(unit) {
    request = new AbortController();
    const { signal } = request;
    status.textContent = 'Cargando la tablatura interactiva…';
    practice.append(status);
    try {
      const response = await fetch(unit.tex, { signal });
      if (!response.ok) throw new Error(String(response.status));
      const tex = await response.text();
      if (signal.aborted) return;
      if (!score) {
        score = createScore(stage, {
          stave: 'tab',
          onBeatClick: i => score.highlightBeat(i),
          onPlaying(playing) {
            if (playing) stop();
            ctx.engine.notePlaying('rock-attitude', playing);
          },
        });
        toolbar = scoreToolbar(score, { layout: true });
      }
      practice.append(toolbar, stage);
      await score.load(tex);
      if (signal.aborted) return;
      status.textContent = 'Toca una nota para verla en el mástil. La transcripción es aproximada y se reproduce por separado del vídeo.';
      const bpm = { '0-lesson-1': 110, '1-lesson-3': 90, '1-lesson-4': 90, '1-lesson-5': 90 }[unit.id];
      if (bpm) status.textContent += ` La imagen no indica tempo. Para practicar se han elegido ${bpm} BPM.`;
    } catch {
      if (signal.aborted) return;
      practice.replaceChildren(status);
      status.textContent = 'No se pudo cargar la transcripción. Puedes practicar con la imagen original.';
    }
  }

  function show(i) {
    reset();
    index = i;
    const u = units[index];
    const group = units.filter(item => item.level === u.level);
    const save = () => ctx.storage.set('rock-attitude', { unit: u.id, done: [...done] });
    save();
    const level = select(levels.map((label, value) => ({ label, value })), u.level,
      value => show(units.findIndex(item => item.level === +value)), { 'aria-label': 'Nivel' });
    const picker = select([], '', value => show(+value), { 'aria-label': 'Contenido' });
    const progress = h('span', { class: 'hint', 'aria-live': 'polite' });
    const complete = button('', { onClick() {
      if (done.has(u.id)) done.delete(u.id);
      else done.add(u.id);
      save();
      update();
    } });
    function update() {
      picker.replaceChildren(...group.map(item => h('option', { value: units.indexOf(item), selected: item === u },
        (done.has(item.id) ? '✓ ' : '') + item.name)));
      progress.textContent = group.filter(item => done.has(item.id)).length + ' de ' + group.length + ' en este nivel';
      complete.textContent = done.has(u.id) ? '✓ Completado' : 'Marcar como completado';
      complete.setAttribute('aria-pressed', done.has(u.id));
    }
    update();
    const row = (...children) => h('div', { class: 'row' }, children);
    const sync = () => players().forEach(p => { p.playbackRate = speed; p.loop = loop; });
    function media(tag, src) {
      const player = h(tag, { controls: true, playsinline: true, preload: 'metadata', src,
        style: 'display:block;width:100%;max-height:46vh;border-radius:12px;background:#000',
        onplay() {
          if (score?.state.playing) score.pause();
          players().forEach(p => { if (p !== player) p.pause(); });
        },
        onloadedmetadata: sync,
        onerror() { player.replaceWith(h('p', { class: 'hint' }, 'Este archivo del curso no está disponible en este equipo.')); },
      });
      return player;
    }
    const pdf = u.sheet.endsWith('.pdf');
    const open = h('a', { href: u.sheet, target: '_blank', rel: 'noopener', class: 'btn btn-outline' },
      pdf ? 'Abrir PDF' : 'Ampliar tablatura');
    panel.replaceChildren(
      row(level, picker,
        button('← Anterior', { attrs: { disabled: !index }, onClick: () => show(index - 1) }),
        button('Siguiente →', { variant: 'accent', attrs: { disabled: index === units.length - 1 }, onClick: () => show(index + 1) })),
      row(complete, progress),
      row(h('label', {}, 'Velocidad ', select([50, 60, 75, 85, 100, 110].map(value => ({ value, label: value + ' %' })),
        Math.round(speed * 100), v => { speed = +v / 100; sync(); })),
        toggle('Repetir', loop, v => { loop = v; sync(); }), open),
      media('video', u.video),
      ...(u.audio.length ? [
        h('p', { class: 'hint' }, 'Escucha la frase, repite dos compases al 60 % y prueba a tocarlos sobre la base sin mirar la tablatura.'),
        h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px' },
          u.audio.map(a => h('div', { class: 'stack' }, h('strong', {}, a.label), media('audio', a.src)))),
      ] : []),
      ...(pdf ? [h('iframe', { title: u.name + ' · PDF', src: u.sheet, style: 'width:100%;height:62vh;border:0' })] : [
        row(h('h2', {}, 'Tablatura interactiva'),
          h('a', { class: 'btn btn-outline', href: u.tex, download: u.tex.split('/').pop() }, 'Descargar alphaTex')),
        practice,
        h('details', {}, h('summary', {}, 'Consultar la tablatura original'),
          h('a', { href: u.sheet, target: '_blank', rel: 'noopener' },
            h('img', { alt: u.name + ' · ' + levels[u.level], src: u.sheet, style: 'width:100%;display:block;background:white;border-radius:10px' }))),
      ]),
    );
    if (u.tex) loadPractice(u);
    sync();
  }
  show(index);
}

export default { id: 'rock-attitude', title, group: 'practice', icon: '⚡', isNew: true, mount };
