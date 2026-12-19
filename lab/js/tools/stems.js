import { h, button, select } from '../ui/dom.js';
import { header } from './common.js';
import { practiceTransport } from './stemPractice.js';
export { loopPosition } from './stemPractice.js';

const tracks = { guitar:'Guitarra', vocals:'Voz', drums:'Batería', bass:'Bajo', piano:'Piano', other:'Otros' };
const deformerTracks = {
  e_guitar:'Guitarra eléctrica', ac_guitar:'Guitarra acústica', vocals:'Voz', drums:'Batería',
  bass:'Bajo', piano:'Piano', keys:'Teclados', strings:'Cuerdas', wind:'Viento',
  pitched_perc:'Percusión afinada', sitar:'Sitar', sfx:'Efectos',
};
export const mixerTracks = mode => mode === 'deformer' ? deformerTracks :
  mode === 'guitar' ? { guitar:tracks.guitar, backing:'Base' } : tracks;
const isGuitar = c => ['guitar','ac_guitar','e_guitar'].includes(c.id);
const row = (...children) => h('div', { class:'row' }, children);
const hint = text => h('p', { class:'hint' }, text);
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

const modes = {
  deformer: ['DeFormer-M · 12 pistas', 'deformer'],
  fast: ['Rápido · HTDemucs 6s', 'demucs'],
  high: ['Alta calidad · BS-RoFormer SW', 'bs'],
  guitar: ['Especial guitarra · MelBand RoFormer', 'mel'],
  ensemble: ['Máxima calidad · Combinación', 'demucs', 'bs', 'mel'],
};
const modeName = song => modes[song.mode]?.[0] ?? ('HTDemucs · ' + (song.shifts === 3 ? '3 pasadas' : '1 pasada'));
const packs = { demucs:['HTDemucs 6s',55], bs:['BS-RoFormer SW',699], mel:['MelBand Guitar',45], deformer:['DeFormer-M · Meta',611] };

function mixer(host, song, ctx, songs) {
  const labels = mixerTracks(song.mode);
  const controller = new AbortController();
  const url = id => '/stems/lab/' + song.id + '/' + id + '.wav';
  const download = (id, label) => h('a', { class:'btn btn-outline btn-sm', href:url(id),
    download:song.name + ' - ' + id + '.wav', 'aria-label':'Descargar ' + (labels[id] || tracks[id] || 'base sin guitarra') }, label);
  const audio = new AudioContext({ sampleRate:44100 });
  const channels = [];
  const transport = practiceTransport(audio, channels, song, ctx, controller.signal);
  let endComparison = () => {};
  const strips = Object.entries(labels).map(([id, name]) => {
    const gain = audio.createGain();
    gain.connect(audio.destination);
    const channel = { id, gain, volume:1, muted:false };
    channels.push(channel);
    const volume = h('input', { type:'range', min:0, max:100, value:100, 'aria-label':'Volumen de ' + name,
      style:'min-width:0;width:100%;accent-color:var(--orange)',
      oninput() { endComparison(); channel.volume = +volume.value / 100; channel.muted = false; update(); } });
    const mute = button('Silenciar', { onClick() { endComparison(); channel.muted = !channel.muted; update(); } });
    const solo = button('Solo', { onClick:() => preset(c => c.id !== id) });
    function update() {
      mute.textContent = channel.muted ? 'Activar' : 'Silenciar';
      mute.setAttribute('aria-pressed', channel.muted);
      volume.style.opacity = channel.muted ? '.35' : '1';
      gain.gain.setTargetAtTime(channel.muted ? 0 : channel.volume, audio.currentTime, .012);
    }
    channel.update = update;
    return h('div', { class:'stem-strip' }, h('strong', {}, name), volume, solo, mute, download(id, '↓ WAV'));
  });
  function preset(muted) {
    endComparison();
    for (const channel of channels) { channel.muted = muted(channel); channel.update(); }
  }
  // Solo se comparan archivos derivados del mismo audio.
  const choices = [{ label:modeName(song), src:url('guitar') }];
  if (song.mode === 'ensemble') {
    for (const [id, label] of [['fast','HTDemucs'], ['high','BS-RoFormer SW'], ['specialist','MelBand Guitar']]) {
      choices.push({ label, src:url(id) });
    }
  }
  for (const other of songs) {
    if (song.digest && other.digest === song.digest && song.id !== other.id && other.mode !== song.mode) {
      choices.push({ label:modeName(other), src:'/stems/lab/' + other.id + '/guitar.wav' });
    }
  }
  const guitar = channels.find(c => c.id === 'guitar');
  let revision = 0;
  const compare = h('div', { class:'stack', hidden:true });
  if (choices.length > 1) {
    const options = choices.map(({label}, value) => ({label, value}));
    const picker = ['A','B'].map((side,i) => select(options, i, () => audition(i), { 'aria-label':'Modelo ' + side, style:'max-width:100%' }));
    const switches = ['A','B'].map((side,i) => button('Escuchar ' + side, { onClick:() => audition(i) }));
    const note = hint('Escucha ambas guitarras en la misma posición del bucle.');
    const restore = button('Volver a la mezcla', { onClick:() => audition(-1) });
    endComparison = () => {
      revision++;
      switches.forEach(btn => btn.setAttribute('aria-pressed', 'false'));
      note.textContent = 'Mezcla · ' + choices[0].label;
      transport.endPreview();
    };
    compare.append(h('strong', {}, 'Comparar guitarras A/B'), ...picker.map((el,i) => row(switches[i], el)), row(restore, note));
    async function audition(side) {
      const current = ++revision;
      const choice = choices[side < 0 ? 0 : +picker[side].value];
      note.textContent = 'Cargando guitarra…';
      try {
        if (side >= 0 && !choice.buffer) {
          const res = await fetch(choice.src, { signal:controller.signal });
          if (!res.ok) throw new Error();
          choice.buffer = await audio.decodeAudioData(await res.arrayBuffer());
        }
        if (current !== revision || controller.signal.aborted) return;
        switches.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === side)));
        note.textContent = (side < 0 ? 'Mezcla · ' : (side ? 'B · ' : 'A · ')) + choice.label;
        transport.restart(side >= 0, side >= 0 ? choice.buffer : null);
      } catch { note.textContent = 'No se pudo abrir esta guitarra.'; }
    }
  }
  host.replaceChildren(
    h('div', { class:'kicker' }, modeName(song) + ' · ' + song.gpu),
    h('h2', { style:'overflow-wrap:anywhere' }, song.name),
    row(button('Solo guitarra', { onClick:() => preset(c => !isGuitar(c)) }),
      button('Sin guitarra', { onClick:() => preset(isGuitar) }),
      song.mode === 'deformer' ? download('guitar','↓ Ambas guitarras') : null,
      button('Todas', { onClick:() => preset(() => false) }), download('backing', '↓ Base sin guitarra')),
    transport.el, compare, ...strips,
    hint('Las pistas son estimaciones. Puede quedar parte de la guitarra en otros canales. La base descargable resta la guitarra del audio original.'));
  (async () => {
    try {
      for (const c of channels) {
        const response = await fetch(url(c.id), { signal:controller.signal });
        if (!response.ok) throw new Error();
        c.buffer = await audio.decodeAudioData(await response.arrayBuffer());
        if (controller.signal.aborted) return;
      }
      if (guitar) choices[0].buffer = guitar.buffer;
      compare.hidden = choices.length < 2;
      transport.ready();
    } catch {
      if (!controller.signal.aborted) transport.message.textContent = 'No se pudieron abrir todas las pistas. Puedes descargar los WAV por separado.';
    }
  })();
  return () => { controller.abort(); audio.close(); };
}

function mount(root, ctx) {
  let job, dispose, songs = [];
  const life = new AbortController();
  const file = h('input', { type:'file', accept:'.mp3,.wav,.flac,.ogg', 'aria-label':'Canción', style:'max-width:100%' });
  const quality = select(Object.entries(modes).map(([value,[label]]) => ({ value, label })),
    'high', updateMode, { 'aria-label':'Calidad', style:'max-width:100%' });
  const detail = hint('');
  const status = h('div', { class:'hint', role:'status' });
  const progress = h('progress', { max:100, value:0, hidden:true, style:'width:100%;accent-color:var(--orange)' });
  const submit = button('Separar pistas', { variant:'accent', onClick:run });
  const cancel = button('Cancelar', { attrs:{ hidden:true }, onClick:() => job?.abort() });
  const library = h('div');
  const modelStatus = h('span', { class:'hint', role:'status' });
  const verify = button('Comprobar modelos', { onClick:() => checkModel() });
  const manager = h('div', { class:'stack' });
  let info, checking = false;
  function updateMode() {
    const mode = quality.value;
    const missing = modes[mode].slice(1).filter(id => !info?.packs[id]?.ready);
    submit.disabled = !!job || checking || !info?.gpu || missing.length > 0;
    detail.textContent = ({
      fast:'6 pistas y base · 74 MB/min',
      deformer:'12 pistas, ambas guitarras juntas y base sin guitarras · 148 MB/min · Meta, CC BY-NC 4.0 (uso no comercial)',
      high:'6 pistas y base · 74 MB/min',
      guitar:'Guitarra y base sin guitarra · 21 MB/min',
      ensemble:'6 pistas, base y tres versiones de guitarra para comparar A/B · 106 MB/min',
    })[mode] + (info && missing.length ? ' · Instala los modelos pendientes.' : '');
  }
  async function checkModel(id) {
    checking = verify.disabled = true;
    manager.inert = true;
    updateMode();
    modelStatus.textContent = id ? 'Instalando y verificando ' + packs[id][0] + '…' : 'Comprobando modelos y CUDA…';
    try {
      if (id) {
        const res = await fetch('/api/stems/model', { method:'POST', headers:{ 'X-Install':id }, signal:life.signal });
        if (!res.ok) throw new Error((await res.json()).error);
      }
      const response = await fetch('/api/stems/model', { signal:life.signal });
      if (!response.ok) throw new Error('Actualiza el servidor local con npm start.');
      info = await response.json();
      manager.replaceChildren(...Object.entries(packs).map(([key,[name,size]]) => {
        const state = info.packs[key];
        if (!state) return hint('Reinicia el servidor local para activar ' + name + '.');
        return row(h('strong', {}, name), hint(size + ' MB'), state.ready ? '✓ Verificado' :
          button(state.hasWeights ? 'Restaurar configuración' : 'Descargar modelo', { onClick:() => checkModel(key) }));
      }));
      modelStatus.textContent = !info.runtime ? 'Revisa Python, Demucs y PyTorch en .venv-sep.'
        : info.gpu || 'CUDA no disponible. Revisa los controladores de NVIDIA.';
    } catch (error) {
      modelStatus.textContent = error.message;
    } finally {
      checking = verify.disabled = manager.inert = false;
      updateMode();
    }
  }
  const host = h('section', { class:'panel stack', hidden:true });
  root.append(header('Tocar y escribir · Separación local', 'Separar pistas',
    'Escucha la guitarra por separado, aprende una frase y silénciala para tocar con el grupo.'),
    h('section', { class:'panel stack' }, row(modelStatus, verify), manager, row(file, quality, submit, cancel), detail,
      hint('MP3, WAV, FLAC u OGG · Hasta 10 minutos y 256 MB. Procesamiento local con CUDA. Archivos en stems/lab.'),
      progress, status, library), host);
  function refresh(preferred = ctx.storage.get('stems-last', '')) {
    if (!songs.length || life.signal.aborted) return;
    function open(id) {
      dispose?.();
      ctx.storage.set("stems-last", id);
      host.hidden = false;
      dispose = mixer(host, songs.find(s => s.id === id), ctx, songs);
    }
    const picker = select(songs.map(s => ({ value:s.id, label:s.name + ' · ' + clock(s.duration) + ' · ' + modeName(s) })),
      songs.find(s => s.id === preferred)?.id ?? songs[0].id, open, { 'aria-label':'Canciones separadas', style:'max-width:100%' });
    library.replaceChildren(h('label', {}, 'Canciones separadas ', picker));
    open(picker.value);
  }
  async function run() {
    const song = file.files[0];
    if (!song || song.size > 256 * 1024 ** 2) {
      status.textContent = 'Elige un archivo de audio de hasta 256 MB.'; return;
    }
    job = new AbortController();
    manager.inert = true;
    submit.disabled = verify.disabled = file.disabled = quality.disabled = true;
    progress.hidden = cancel.hidden = false;
    progress.value = 0;
    status.textContent = 'Preparando el modelo local…';
    try {
      const response = await fetch('/api/stems', { method:'POST', body:song, signal:job.signal,
        headers:{ 'Content-Type':'application/octet-stream', 'X-Song':encodeURIComponent(song.name), 'X-Quality':quality.value } });
      if (!response.ok) throw new Error((await response.json()).error);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '', gpu = 'CUDA';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) throw new Error('El proceso terminó sin generar las pistas.');
        const lines = (pending + value).split('\n');
        pending = lines.pop();
        for (const line of lines) {
          const data = JSON.parse(line);
          if (data.error) throw new Error(data.error);
          if (data.gpu) gpu = data.gpu;
          if (data.result) {
            songs.unshift(data.result);
            refresh(data.result.id);
            status.textContent = 'Separación guardada en el equipo.';
            return;
          }
          if (data.progress) {
            progress.value = data.progress;
            status.textContent = gpu + ' · ' + (data.progress >= 95 ? 'Guardando' : 'Separando') + ' · ' + data.progress + ' %';
          }
        }
      }
    } catch (error) {
      status.textContent = job.signal.aborted ? 'Separación cancelada.' : error.message;
    } finally {
      submit.disabled = verify.disabled = file.disabled = quality.disabled = false;
      progress.hidden = cancel.hidden = true;
      job = null;
      manager.inert = false;
      updateMode();
    }
  }
  checkModel();
  fetch('/api/stems', { signal:life.signal }).then(r => r.json()).then(list => {
    if (!Array.isArray(list)) throw new Error();
    songs = list; refresh();
  }).catch(() => { status.textContent = 'Abre el Lab con el servidor local actualizado (npm start).'; });
  ctx.onCleanup(() => { life.abort(); job?.abort(); dispose?.(); });
}

export default { id:'stems', title:'Separar pistas', group:'play', icon:'≋', isNew:true, mount };
