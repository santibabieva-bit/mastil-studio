import { h, button, select } from '../ui/dom.js';
import { startStems } from '../audio/stemTempo.js';

const row = (...children) => h('div', { class:'row' }, children);
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const stamp = t => {
  const ticks = Math.round(t * 10);
  return Math.floor(ticks / 600) + ':' + String(Math.floor(ticks / 10) % 60).padStart(2, '0') + '.' + ticks % 10;
};

export function loopPosition(position, a, b) {
  return b > a && position >= b ? a + (position - a) % (b - a) : position;
}

export function practiceTransport(audio, channels, song, ctx, signal) {
  const key = 'stem-practice-' + (song.digest || song.id);
  const saved = ctx.storage.get(key, {}) || {};
  const duration = song.duration;
  let speed = saved.speed || 1, offset = saved.offset || 0;
  let a = saved.a ?? null, b = saved.b || 0;
  let items = saved.items || [], stop, started, frame;
  const rawTime = () => offset + (stop ? Math.max(0, audio.currentTime - started) * speed : 0);
  const position = () => loopPosition(rawTime(), a ?? 0, b);
  const save = () => ctx.storage.set(key, { speed, offset:position(), a, b, items });
  const canvas = h('canvas', { width:1600, height:128, 'aria-hidden':true });
  const pins = h('div', { class:'stem-pins' });
  const cursor = h('div', { class:'stem-cursor' });
  const range = h('div', { class:'stem-region' });
  const slider = h('input', { type:'range', min:0, max:duration, step:0.01, value:0,
    'aria-label':'Posición', oninput:() => showTime(+slider.value), onchange:() => jump(+slider.value) });
  const time = h('span', { class:'mono' });
  const message = h('div', { class:'hint', role:'status' }, 'Cargando pistas…');
  const play = button('▶ Reproducir', { variant:'accent', attrs:{ disabled:true },
    onClick:() => stop ? pause() : start() });
  let span = duration, left = 0, loaded = false;
  const percent = t => (t - left) * 100 / span;
  const zoom = select([{ value:0, label:'Onda completa' },
    ...[60, 15, 5].filter(n => n < duration).map(value => ({ value, label:value + ' segundos' }))],
    0, () => { span = +zoom.value || duration; center(position()); showTime(position()); },
    { 'aria-label':'Ampliación de onda' });
  const limits = h('span', { class:'hint' });
  function center(t) {
    left = clamp(t - span / 2, 0, duration - span);
    limits.textContent = stamp(left) + ' – ' + stamp(left + span);
    if (loaded) waveform();
    draw();
  }
  const ramp = select([{ value:0, label:'Velocidad fija' },
    ...[1, 3, 5].map(value => ({ value, label:'+5 % cada ' + (value === 1 ? 'vuelta' : value + ' vueltas') }))],
    0, () => { if (b) seek(a); }, { 'aria-label':'Subida gradual hasta el 100 %' });
  function showTime(t) {
    if (span < duration && (t < left || t > left + span)) center(t);
    cursor.style.left = percent(t) + '%';
    time.textContent = stamp(t) + ' / ' + stamp(duration);
  }
  function paint() {
    if (stop && b && +ramp.value && speed < 1) {
      const completed = Math.floor((rawTime() - a) / (b - a));
      if (completed >= +ramp.value) {
        changeRate(Math.min(100, Math.round(speed * 100) + 5));
        return;
      }
    }
    if (stop && position() >= duration) { pause(); offset = 0; save(); }
    if (!slider.matches(':active')) { slider.value = position(); showTime(+slider.value); }
    if (stop) frame = requestAnimationFrame(paint);
  }
  function pause() {
    offset = position();
    cancelAnimationFrame(frame);
    stop?.();
    stop = null;
    play.textContent = '▶ Reproducir';
    ctx.engine.notePlaying('stems', false);
    save();
  }
  let preview = null;
  const previewGain = audio.createGain();
  previewGain.connect(audio.destination);
  function start() {
    if (play.disabled || stop) return;
    audio.resume();
    if (offset >= duration || (b && (offset < a || offset >= b))) offset = b ? a : 0;
    started = audio.currentTime + 0.03;
    const sources = preview ? [{ buffer:preview, gain:previewGain, volume:1, muted:false }] : channels;
    stop = startStems(audio, sources, { offset, start:started, speed, a, b });
    play.textContent = 'Ⅱ Pausa';
    ctx.engine.notePlaying('stems', true);
    paint();
  }
  function seek(t) {
    const playing = !!stop;
    pause();
    offset = clamp(t, 0, duration);
    if (playing) start();
    else paint();
    save();
  }
  function jump(t) {
    if (b && (t < a || t >= b)) { a = null; b = 0; draw(); }
    seek(t);
  }
  function changeRate(value) {
    const t = position();
    speed = value / 100;
    rate.value = value;
    seek(t);
  }
  const rate = select(Array.from({ length:19 }, (_,i) => {
    const value = 35 + i * 5;
    return { value, label:value + ' %' };
  }), Math.round(speed * 100), v => changeRate(+v), { 'aria-label':'Velocidad de práctica' });
  const markA = button('A · Inicio', { onClick() {
    const t = position();
    if (duration - t < 0.2) { message.textContent = 'Marca A un poco antes del final.'; return; }
    a = t; b = 0; draw();
    message.textContent = 'Avanza hasta el final de la frase y pulsa B.';
    seek(t);
  } });
  const markB = button('B · Fin', { onClick() {
    const end = position();
    if (end < (a ?? 0) + 0.2) { message.textContent = 'Marca B al menos 0,2 s después de A.'; return; }
    a ??= 0; b = end;
    draw();
    message.textContent = 'Bucle activo. Ajusta A y B con los botones ± o ponle un nombre para guardarlo.';
    seek(a);
  } });
  const clear = button('Quitar bucle', { onClick() {
    const t = position();
    a = null; b = 0; draw();
    message.textContent = ''; seek(t);
  } });
  function adjust(side, delta) {
    if (side === 'A') a = clamp((a ?? 0) + delta, 0, (b || duration) - 0.2);
    else { a ??= 0; b = clamp((b || position()) + delta, a + 0.2, duration); }
    draw(); seek(a);
  }
  function edge(side, action) {
    const nudge = sign => button(sign > 0 ? '+' : '−', {
      attrs:{ 'aria-label':side + (sign > 0 ? ' más' : ' menos') + ' 0,1 segundos' },
      onClick:() => adjust(side, sign * .1),
    });
    return h('div', { class:'stem-edge' }, nudge(-1), action, nudge(1));
  }
  const name = h('input', { type:'text', maxlength:48, placeholder:'Intro, estribillo, solo…', 'aria-label':'Nombre del pasaje' });
  const list = h('div', { class:'stem-saved' });
  const saveLoop = button('Guardar bucle', { onClick:() => add(true) });
  const saveMark = button('＋ Marcador', { onClick:() => add(false) });
  function add(loop) {
    if (loop && !b) return;
    const label = name.value.trim() || (loop ? 'Bucle ' : 'Marca ') + (items.length + 1);
    items.push({ label, start:loop ? a : position(), end:loop ? b : 0, speed });
    name.value = '';
    items.sort((x,y) => x.start - y.start);
    message.textContent = 'Guardado en este navegador · ' + label;
    draw(); save();
  }
  function recall(item) {
    a = item.end ? item.start : null;
    b = item.end;
    if (b) { speed = item.speed; rate.value = Math.round(speed * 100); }
    draw(); seek(item.start);
    message.textContent = item.label;
  }
  function draw() {
    markA.textContent = 'A · ' + (a == null ? 'Inicio' : stamp(a));
    markB.textContent = 'B · ' + (b ? stamp(b) : 'Fin');
    clear.disabled = a == null;
    saveLoop.disabled = !b;
    ramp.disabled = !b;
    range.hidden = a == null || a > left + span || (b || a) < left;
    range.style.left = percent(a || 0) + '%';
    range.style.width = (b ? 100 * (b - a) / span : 0) + '%';
    const occupied = [];
    pins.replaceChildren();
    list.replaceChildren();
    for (const [i,item] of items.entries()) {
      const title = item.label + ' · ' + stamp(item.start) + (item.end ? ' – ' + stamp(item.end) + ' · ' + Math.round(100 * item.speed) + ' %' : '');
      const open = () => recall(item);
      const pin = button(String(i+1), { title, onClick:open, attrs:{ 'aria-label':'Ir a ' + title } });
      if (item.start >= left && item.start <= left + span) {
        const x = percent(item.start);
        const level = occupied.findIndex(last => (x - last) * wave.clientWidth >= 2500);
        const lane = level < 0 ? occupied.length : level;
        occupied[lane] = x;
        pin.style.left = 'clamp(12px,' + x + '%,100% - 12px)';
        pin.style.top = (2 + 22 * (lane % 4)) + 'px';
        pins.append(pin);
      }
      const actions = [button((i+1) + ' · ' + title, { onClick:open })];
      if (!item.end) {
        const next = items.find(x => !x.end && x.start >= item.start + 0.2);
        if (duration - item.start >= 0.2) actions.push(button('↻', {
          title:next ? 'Repetir hasta ' + next.label : 'Repetir hasta el final',
          onClick:() => recall({ ...item, end:next?.start ?? duration, speed }),
        }));
      }
      actions.push(button('✎', { title:'Renombrar ' + item.label, onClick() {
        const value = window.prompt('Nombre del pasaje', item.label)?.trim();
        if (value) { item.label = value.slice(0,48); draw(); save(); }
      } }), button('×', { title:'Eliminar ' + item.label, onClick() {
        items.splice(i,1); draw(); save();
      } }));
      list.append(row(actions));
    }
  }
  const wave = h('div', { class:'stem-wave', onpointerdown(e) {
    if (e.target.closest('button')) return;
    const rect = wave.getBoundingClientRect();
    jump(left + clamp((e.clientX - rect.left) / rect.width, 0, 1) * span);
  } }, canvas, range, cursor, pins);
  const el = h('div', { class:'stack stem-practice' },
    row(zoom, limits), wave, slider,
    row(play, time, button('−5 s', { onClick:() => jump(position() - 5) }),
      button('+5 s', { onClick:() => jump(position() + 5) })),
    row(h('strong', {}, 'Velocidad'), rate, [50,75,100].map(v => button(v + ' %', { onClick:() => changeRate(v) })),
      h('span', { class:'hint' }, 'Afinación original')),
    row(edge('A', markA), edge('B', markB), clear),
    row(ramp, h('span', { class:'hint' }, 'En bucle, hasta el 100 %')),
    row(name, saveMark, saveLoop), message, list,
    h('div', { class:'hint' }, 'Espacio · reproducir o pausar　 A / B · delimitar bucle　 M · marcador　 ↻ · repetir hasta la siguiente marca'));
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !el.isConnected ||
        e.target.closest('input,select,textarea,[contenteditable=true],dialog') || document.querySelector('dialog[open]')) return;
    if (e.key === ' ' && e.target.closest('button,a')) return;
    const action = new Map([[' ',play],['a',markA],['b',markB],['m',saveMark]]).get(e.key.toLowerCase());
    if (action) { e.preventDefault(); action.click(); }
  }, { signal });
  window.addEventListener('pagehide', save, { signal });
  signal.addEventListener('abort', pause, { once:true });
  center(offset); paint();
  function waveform() {
    // Muestra la energía de las pistas sin crear una segunda copia de la canción.
    const g = canvas.getContext('2d');
    const bins = new Float32Array(800);
    const block = new Float32Array(Math.ceil(span * audio.sampleRate / bins.length));
    for (const c of channels) {
      for (let i=0; i<bins.length; i++) {
        const from = Math.round((left + span * i / bins.length) * audio.sampleRate);
        const remaining = c.buffer.length - from;
        if (remaining <= 0) break;
        c.buffer.copyFromChannel(block, 0, from);
        for (let j=0; j<Math.min(remaining,block.length); j+=12) bins[i] += block[j] ** 2;
      }
    }
    g.clearRect(0, 0, canvas.width, canvas.height);
    const peak = Math.max(1e-8, ...bins);
    g.fillStyle = getComputedStyle(el).getPropertyValue('--orange').trim() || '#ffa120';
    bins.forEach((v,i) => {
      const height = 2 + 120 * Math.sqrt(v / peak);
      g.fillRect(i*2, 64 - height/2, 1.6, height);
    });
  }
  function ready() {
    loaded = true;
    center(position());
    play.disabled = false;
    message.textContent = 'Pulsa sobre la onda para saltar a una parte de la canción.';
  }
  return { el, ready, message, endPreview() {
    if (preview) this.restart(false);
  }, restart(auto, buffer=null) {
    preview = buffer;
    if (stop) seek(position());
    else if (auto) start();
  } };
}
