/**
 * Autograbación: graba audio (o audio y vídeo) mientras tocas y revísalo
 * después a velocidad reducida con la forma de onda para detectar notas
 * sucias, tensión o pulso irregular. Las tomas viven sólo en esta pestaña.
 */

import { button, clear, h, segmented } from '../ui/dom.js';
import { header } from './common.js';
import { buildDrill, drillTimeline, DRILL_LIST } from '../core/drills.js';
import { parseRoot, TUNINGS } from '../core/music.js';

const RATES = [
  { value: 0.25, label: '25 %' },
  { value: 0.5, label: '50 %' },
  { value: 0.75, label: '75 %' },
  { value: 1, label: '100 %' },
];

function mount(root, ctx) {
  const state = { video: false, rate: 0.75, recording: false, takes: [], selected: -1 };
  let stream = null;
  let media = null;
  let chunks = [];
  let startedAt = 0;
  let tick = 0;
  const clock = h('div', { class: 'big-number', style: 'text-align:center' }, '00:00');
  const status = h('p', { class: 'hint', style: 'text-align:center' }, 'Pulsa «Grabar», toca y luego revisa tu toma a velocidad lenta.');
  const recBtn = button('● Grabar', { variant: 'accent', attrs: { class: 'btn btn-accent btn-lg' }, onClick: toggle });
  const takesBox = h('div', { class: 'stack' });
  const viewer = h('div', { class: 'stack' });
  let disposed = false;
  const p = ctx.params;
  const guide = h('div', { class: 'stack' });
  let showAt = () => {};
  if (DRILL_LIST.some(d => d.id === p.drill)) {
    const { events, drill } = buildDrill(p.drill, {
      tuning: TUNINGS.standard.midi, root: parseRoot(p.root || 'A')?.pc ?? 9,
      variant: Math.max(0, Math.floor(+p.variant || 0)), startFret: Math.min(12, Math.max(1, +p.fret || 5)),
    });
    const sub = drill.grid ?? Math.min(4, Math.max(1, +p.sub || 2));
    const bpm = Math.min(300, Math.max(30, +p.bpm || 70));
    const { starts, total } = drillTimeline(events);
    const note = h('strong', {});
    const tab = h('div', { style: 'overflow:auto;display:flex;gap:6px;max-width:100%' });
    const marks = events.map((e,i) => h('span', { class:'pill',style:'flex:none' },
      (i+1)+' · '+(e.s+1)+'ª/'+e.f+' '+(e.pick==='D'?'↓':e.pick==='U'?'↑':e.art??'')));
    tab.append(...marks);
    guide.append(h('h2',{},drill.title+' · '+bpm+' bpm'),note,tab,
      h('p',{class:'hint'},'Entrada de cuatro pulsos. Cada marca indica cuerda y traste. La guía sigue el tiempo de la toma, sin identificar movimientos automáticamente.'));
    let active = -2;
    showAt = seconds => {
      const beats = seconds*bpm/60-4;
      const step = (beats*sub)%total;
      const index = beats<0 ? -1 : starts.findLastIndex(t => t<=step);
      if (index!==active) {
        if (marks[active]) marks[active].style.background='';
        if (marks[index]) {
          marks[index].style.background='#ed9b42';
          tab.scrollLeft=Math.max(0,marks[index].offsetLeft-marks[0].offsetLeft-tab.clientWidth/2);
        }
        active=index;
      }
      note.textContent=beats<0?'Entrada · '+Math.ceil(-beats):'Vuelta '+(1+Math.floor(beats*sub/total))+' · '+marks[index].textContent;
    };
    showAt(0);
  }

  ctx.onCleanup(() => {
    disposed = true;
    clearInterval(tick);
    stopStream();
    state.takes.forEach((t) => URL.revokeObjectURL(t.url));
  });

  function stopStream() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  async function toggle() {
    if (state.recording) { media.stop(); return; }
    if (!window.MediaRecorder) { status.textContent = 'Este navegador no soporta grabación (MediaRecorder).'; return; }
    recBtn.disabled = true;
    const video = state.video;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video });
      if (disposed) { stopStream(); return; }
      media = new MediaRecorder(stream);
    } catch {
      stopStream();
      status.textContent = 'No he podido acceder al micrófono o la cámara. Revisa los permisos (HTTPS o localhost).';
      return;
    } finally { recBtn.disabled = false; }
    chunks = [];
    media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    media.onstop = async () => {
      clearInterval(tick);
      if (disposed) return;
      const seconds = (performance.now() - startedAt) / 1000;
      const blob = new Blob(chunks, { type: media.mimeType || (state.video ? 'video/webm' : 'audio/webm') });
      stopStream();
      state.recording = false;
      recBtn.textContent = '● Grabar';
      recBtn.classList.remove('is-running');
      const take = { id: Date.now(), blob, url: URL.createObjectURL(blob), video, seconds, peaks: null };
      state.takes.unshift(take);
      for (const old of state.takes.splice(5)) URL.revokeObjectURL(old.url);
      ctx.logSeconds(Math.round(seconds));
      state.selected = 0;
      status.textContent = 'Toma guardada. Revísala abajo.';
      await computePeaks(take);
      drawTakes();
      drawViewer();
    };
    media.start();
    state.recording = true;
    startedAt = performance.now();
    recBtn.textContent = '■ Parar';
    recBtn.classList.add('is-running');
    status.textContent = 'Grabando…';
    tick = setInterval(() => {
      showAt((performance.now() - startedAt) / 1000);
      const s = Math.floor((performance.now() - startedAt) / 1000);
      clock.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }, p.drill ? 25 : 250);
  }

  async function computePeaks(take) {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const data = await audioCtx.decodeAudioData(await take.blob.arrayBuffer());
      const ch = data.getChannelData(0);
      const bins = 600;
      const size = Math.max(1, Math.floor(ch.length / bins));
      take.peaks = Array.from({ length: bins }, (_, i) => {
        let max = 0;
        for (let k = 0; k < size; k += 1) max = Math.max(max, Math.abs(ch[i * size + k] ?? 0));
        return max;
      });
      take.duration = data.duration;
      audioCtx.close();
    } catch {
      take.peaks = null;
    }
  }

  function drawTakes() {
    clear(takesBox);
    if (!state.takes.length) return;
    takesBox.append(h('h2', {}, 'Tus tomas'), h('div', { class: 'pills' }, ...state.takes.map((t, i) => {
      const b = h('button', { type: 'button', class: `pill pill-btn ${i === state.selected ? 'is-active' : ''}` }, `${t.video ? '🎥' : '🎧'} Toma ${state.takes.length - i} · ${Math.round(t.seconds)} s`);
      b.addEventListener('click', () => { state.selected = i; drawTakes(); drawViewer(); });
      return b;
    })));
  }

  function drawViewer() {
    clear(viewer);
    const take = state.takes[state.selected];
    if (!take) return;
    const el = h(take.video ? 'video' : 'audio', { src: take.url, controls: true, preload: 'auto', style: take.video ? 'width:100%;max-height:320px;border-radius:12px' : 'width:100%' });
    el.preservesPitch = true;
    el.playbackRate = state.rate;
    const canvas = h('canvas', { width: 900, height: 120, class: 'wave', style: 'width:100%;height:120px;cursor:pointer', 'aria-label': 'Forma de onda: clic para saltar' });
    function paint() {
      if (!state.recording) showAt(el.currentTime);
      const c = canvas.getContext('2d');
      const w = canvas.width;
      const ht = canvas.height;
      c.clearRect(0, 0, w, ht);
      const fg = getComputedStyle(canvas).color || '#888';
      c.fillStyle = fg;
      c.globalAlpha = 0.55;
      if (take.peaks) {
        const n = take.peaks.length;
        take.peaks.forEach((p, i) => {
          const bh = Math.max(1, p * ht * 0.95);
          c.fillRect((i / n) * w, (ht - bh) / 2, Math.max(1, w / n - 0.5), bh);
        });
      }
      c.globalAlpha = 1;
      const dur = el.duration || take.duration || take.seconds;
      if (dur) {
        const x = (el.currentTime / dur) * w;
        c.fillStyle = '#d9822b';
        c.fillRect(x - 1, 0, 2, ht);
      }
    }
    el.addEventListener('timeupdate', paint);
    if (p.drill) el.addEventListener('play', () => {
      function sync() {
        if (el.paused || !el.isConnected || disposed) return;
        if (!state.recording) showAt(el.currentTime);
        requestAnimationFrame(sync);
      }
      sync();
    });
    el.addEventListener('loadedmetadata', paint);
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      const dur = el.duration || take.duration;
      if (dur && Number.isFinite(dur)) el.currentTime = ((e.clientX - r.left) / r.width) * dur;
    });
    viewer.append(
      h('section', { class: 'panel stack' },
        h('h2', {}, 'Revisión'),
        take.video ? el : null,
        canvas,
        take.video ? null : el,
        h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Velocidad de revisión (mismo tono)'), segmented(RATES, state.rate, (v) => { state.rate = Number(v); el.playbackRate = state.rate; })),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn-outline', href: take.url, download: `toma-${take.id}.${take.video ? 'webm' : 'webm'}` }, 'Descargar toma'),
          button('Borrar toma', { variant: 'ghost', onClick: () => { URL.revokeObjectURL(take.url); state.takes.splice(state.selected, 1); state.selected = state.takes.length ? 0 : -1; drawTakes(); drawViewer(); } }),
        ),
        h('p', { class: 'hint' }, 'Mira la forma de onda: ataques irregulares, notas que no se apagan y picos desiguales delatan problemas de pulso, silenciado o fuerza.'),
      ),
    );
    paint();
  }

  root.append(
    header('Practicar', 'Autograbación', 'Grábate tocando (audio o vídeo) y revisa la toma a media velocidad con la forma de onda. Es la manera más rápida de ver lo que no notas mientras tocas.'),
    h('section', { class: 'panel stack' },
      clock,
      guide,
      h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Formato'), segmented([{ value: 'audio', label: 'Audio' }, { value: 'video', label: 'Audio y vídeo' }], 'audio', (v) => { state.video = v === 'video'; })),
      h('div', { class: 'row', style: 'justify-content:center' }, recBtn),
      status,
    ),
    takesBox,
    viewer,
    h('p', { class: 'hint' }, 'Las tomas no se envían a ningún sitio y se pierden al cerrar la pestaña: descarga las que quieras conservar.'),
  );
}

export default {
  id: 'recorder',
  title: 'Autograbación',
  group: 'practice',
  icon: '●',
  summary: 'Grábate tocando y revisa la toma a velocidad lenta con forma de onda.',
  isNew: true,
  mount,
};
