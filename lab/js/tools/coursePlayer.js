import { button, h, select, toggle } from '../ui/dom.js';
import { playerCanvas, palette } from '../ui/playerCanvas.js';
import { openStage } from '../ui/stage.js';

// El orden de reproducción de alphaTab incluye repeticiones y casillas.
export function practiceBars(beats, timeline) {
  const weights = new Map();
  for (const beat of beats) {
    const bar = beat.voice.bar.masterBar;
    weights.set(bar.index, (weights.get(bar.index) ?? 0) + beat.notes.length);
  }
  return timeline.map(({ start, end, masterBar }) => ({
    start, end, number: masterBar.index + 1, section: masterBar.section?.text,
    density: (weights.get(masterBar.index) ?? 0) * 960 / Math.max(1, end - start),
  }));
}

// El cambio de herramienta sólo pasa los File en memoria, nunca por la URL.
let pendingFiles = [];
export function takePlayerFiles() {
  const files = pendingFiles;
  pendingFiles = [];
  return files;
}

export function coursePlayer(stage, score, title, items, change, { openFiles, goToScore } = {}) {
  const state = score.state;
  let active = false, bars = [], timeline, beats, song, anchor = null, current = 0;
  const position = h('strong');
  const clock = h('strong');
  const time = ms => Math.floor(ms/60000) + ':' + String(Math.floor(ms/1000)%60).padStart(2,'0');
  function updateTime() {
    if (!active) return;
    const label = time(state.api.timePosition || 0) + ' / ' + time(state.api.endTime || 0);
    if (clock.textContent !== label) clock.textContent = label;
  }
  const selection = h('span');
  const graph = h('div', { class: 'mp-map', role: 'slider', tabindex: 0,
    'aria-label': 'Compás de reproducción', 'aria-valuemin': 1 });
  const marker = h('i', { class: 'mp-marker' });
  const overview = h('canvas', { 'aria-hidden': 'true', width: 2400, height: 56 });
  function drawOverview(events) {
    const c = overview.getContext('2d');
    const width = overview.width / bars.length;
    c.clearRect(0,0,overview.width,overview.height);
    for (const {bar,tick,notes} of events) {
      const {start,end} = bars[bar];
      const x = width * (bar + (tick-start)/Math.max(1,end-start));
      for (const {s} of notes) {
        c.fillStyle = palette[s%8];
        c.fillRect(x+2,4+s*6,Math.max(2,Math.min(22,width/16)),4);
      }
    }
  }
  const band = h('i', { class: 'mp-band', hidden: true });
  const mixer = h('details', {}, h('summary', {}, 'Mezclador'));
  const faster = toggle('+5 % por vuelta hasta el 100 %', false, on => {
    if (on) score.setLoop(true);
  });
  const clear = button('Quitar tramo', { onClick: reset });
  const endpoint = label => h('input',{type:'number',min:1,value:1,'aria-label':label});
  const from = endpoint('Primer compás del bucle');
  const to = endpoint('Último compás del bucle');
  const limits = h('form',{class:'mp-limits',onSubmit:e=>{
    e.preventDefault();
    if (bars.length) repeat(+from.value-1,+to.value-1);
  }},'De',from,'a',to,h('button',{class:'btn',type:'submit'},'Repetir'));
  from.required = to.required = true;
  const action = (label, hint, onClick) => button(label,{ title:hint, attrs:{'aria-label':hint},onClick });
  const canvas = h('canvas',{'aria-label':'Tablatura y mástil en perspectiva'});
  const drawing = playerCanvas(canvas,tick=>score.seekTick(tick));
  const play = action('▶','Reproducir',()=>score.playPause());
  play.classList.add('mp-play');
  const speed = h('strong');
  const rate = delta => score.setSpeed(Math.min(150,Math.max(25,Math.round(state.speed*100)+delta))/100);
  const loop = toggle('Bucle',state.loop,on=>{
    if (!on && !band.hidden) reset();
    else score.setLoop(on);
  });
  const click = toggle('Metrónomo',state.metronome,on=>score.setMetronome(on));
  const track = h('select',{'aria-label':'Pista',onChange:()=>score.setTrack(+track.value)});
  const heading = h('strong');
  const results = h('div');
  const prompt = openFiles ? 'Buscar archivo' : 'Buscar ejercicio';
  const search = h('input',{type:'search',placeholder:prompt+'…','aria-label':prompt});
  const library = h('details',{class:'mp-library'},h('summary',{},'☰ Biblioteca'),h('div',{},search,results));
  function list() {
    const rows = [];
    items.forEach((item,i)=>{
      if(!item.file || !item.label.toLowerCase().includes(search.value.toLowerCase())) return;
      rows.push(action(item.label,item.label,()=>{
        library.open=false;
        change(i);
      }));
    });
    results.replaceChildren(...(rows.length?rows:[items.length?'Sin resultados':'Abre uno o varios archivos para añadirlos a esta sesión.']));
  }
  search.oninput=list;
  library.ontoggle=()=>{ if(library.open) { list(); search.focus(); } };
  const zoom = select([5,6,7,8,10,12,16,24].map(n=>({value:n,label:n+' trastes'})),8,n=>drawing.zoom(+n),{'aria-label':'Trastes visibles'});
  const transport = h('footer',{},
    h('div',{},clock,position,action('−','Reducir velocidad',()=>rate(-5)),speed,action('+','Aumentar velocidad',()=>rate(5)),
      action('◀◀','Compás anterior',()=>seek(Math.max(0,current-1)))),
    play,
    h('div',{},action('▶▶','Compás siguiente',()=>seek(Math.min(bars.length-1,current+1))),
      action('■','Volver al inicio',()=>score.stop()),loop,click,zoom));
  const fileInput = h('input',{type:'file',multiple:true,hidden:true,
    accept:'.gp,.gp3,.gp4,.gp5,.gpx,.gp7,.musicxml,.xml,.mxl'});
  function choose(files) {
    if (!files.length) return;
    library.open=false;
    if (openFiles) openFiles(files);
    else {
      pendingFiles=files;
      panel.close();
      goToScore();
    }
  }
  fileInput.onchange=()=>{
    choose([...fileInput.files]);
    fileInput.value='';
  };
  const openButton=action('Abrir Guitar Pro','Abrir Guitar Pro',()=>fileInput.click());
  openButton.classList.add('mp-open');
  const subtitle=h('small',{},title);
  const panel = h('dialog',{class:'mp-panel','aria-label':'Mástil Player'},
    h('header',{},openButton,fileInput,library,h('div',{class:'mp-title'},heading,subtitle),track,mixer,
      action('⛶','Pantalla completa',()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()),
      action('✕','Cerrar reproductor',()=>panel.close())),
    graph,h('div',{class:'mp-tools'},limits,selection,clear,faster,h('small',{},'Pulsa para saltar · Arrastra para repetir compases')),
    canvas,transport);
  panel.ondragover=e=>e.preventDefault();
  panel.ondrop=e=>{ e.preventDefault(); choose([...e.dataTransfer.files]); };
  const real = action('Vista 3D','Vista 3D',()=>{
    openStage(stage.querySelector('.anim-board'),{title,start3D:true});
  });
  function open() {
    if (active || state.destroyed) return;
    active=true;
    panel.showModal();
    timeline=null;
    refresh();
    play.focus();
  }
  const launch = button('▶ Inmersiva',{variant:'accent',onClick:open});
  launch.disabled=real.disabled=true;
  const views = h('div',{class:'row mp-views'},launch,real);
  const resize=new ResizeObserver(()=>drawing.paint());
  resize.observe(canvas);
  function close() {
    active=false;
    drawing.stop();
    reset();
    library.open=mixer.open=false;
    if(document.fullscreenElement===document.documentElement) document.exitFullscreen();
  }
  panel.onclose=close;
  panel.onkeydown=e=>{
    e.stopPropagation();
    if(e.code==='Space' && !e.target.closest('input,select,button,summary')) {
      e.preventDefault();
      score.playPause();
    }
  };
  function destroy() {
    resize.disconnect();
    drawing.stop();
    if(panel.open) panel.close();
  }
  function reset() {
    anchor = null;
    faster.input.checked = false;
    if (!band.hidden) {
      score.setRange();
      score.setLoop(false);
    }
    band.hidden = clear.hidden = true;
    selection.textContent = '';
  }
  function show(i) {
    if (!bars[i]) return;
    current = i;
    const label = 'Compás ' + bars[i].number + ' · ' + (i + 1) + '/' + bars.length;
    position.textContent = label;
    graph.setAttribute('aria-valuenow', i + 1);
    graph.setAttribute('aria-valuetext', label);
    marker.style.left = (i + .5) * 100 / bars.length + '%';
  }
  function follow(beat, video = false) {
    if (!active || !bars.length || !beat) return;
    const number = beat.voice.bar.masterBar.index + 1;
    const tick = score.tick();
    const i = video ? -1 : bars.findIndex(b => b.start <= tick && tick < b.end && b.number === number);
    show(i < 0 ? bars.findIndex(b => b.number === number) : i);
    drawing.follow(beat,current);
  }
  function refresh() {
    const board = stage.querySelector('.anim-board');
    real.disabled = !board || !!board.closest('[hidden]');
    if (!state.loop) faster.input.checked = false;
    launch.disabled = !state.playerReady || !state.score || !!state.error;
    if (!active || !state.score) return;
    updateTime();
    play.disabled = !state.playerReady;
    play.textContent = state.playing ? 'Ⅱ' : '▶';
    play.title = state.playing ? 'Pausa' : 'Reproducir';
    play.setAttribute('aria-label',play.title);
    speed.textContent = Math.round(state.speed*100)+' %';
    loop.input.checked=state.loop;
    click.input.checked=state.metronome;
    if(state.playing) drawing.run(state.api);
    else drawing.stop();
    const cache = state.api.tickCache?.masterBars;
    if (!cache?.length || (timeline === cache && beats === state.beats)) return;
    if (song !== state.score) {
      reset();
      song = state.score;
      track.replaceChildren(...song.tracks.map((t,i)=>h('option',{value:i},t.name || 'Pista '+(i+1))));
      mixer.hidden = song.tracks.length < 2;
      mixer.replaceChildren(h('summary', {}, 'Mezclador'), ...song.tracks.map((track, i) => {
        const volume = h('input', { type:'range', min:0, max:100, value:100,
          onInput: () => state.api.changeTrackVolume([track], Number(volume.value) / 100) });
        return h('label', {}, track.name || 'Pista ' + (i+1), volume);
      }));
    }
    timeline = cache;
    beats = state.beats;
    bars = practiceBars(beats, timeline);
    from.max=to.max=bars.length;
    if (band.hidden) {
      from.value=1;
      to.value=bars.length;
    }
    track.value=state.track;
    drawOverview(drawing.load(beats,bars,score.tick()));
    graph.setAttribute('aria-valuemax', bars.length);
    const peak = Math.max(1, ...bars.map(b => b.density));
    graph.replaceChildren(...bars.map(b => h('span', {
      style: 'height:' + (8 + 92 * b.density / peak) + '%', title: 'Compás ' + b.number + ' · ' + b.density.toFixed(1) + ' notas por pulso',
    }, b.section)), overview, band, marker);
    show(Math.max(0, bars.findIndex(b => b.end > score.tick())));
  }
  function point(e) {
    const rect = graph.getBoundingClientRect();
    return Math.max(0, Math.min(bars.length - 1, Math.floor((e.clientX-rect.left)*bars.length/rect.width)));
  }
  function range(a,b) {
    const lo = Math.min(a,b), hi = Math.max(a,b);
    band.hidden = clear.hidden = false;
    band.style.left = lo * 100 / bars.length + '%';
    band.style.width = (hi-lo+1) * 100 / bars.length + '%';
    from.value=lo+1;
    to.value=hi+1;
    selection.textContent = 'Bucle ' + (lo+1) + ' – ' + (hi+1);
    return [lo,hi];
  }
  function seek(i) {
    if (!bars[i]) return;
    show(i);
    drawing.jump(i);
    score.seekTick(bars[i].start);
  }
  function repeat(a,b) {
    const [lo,hi] = range(a,b);
    score.setRange(bars[lo].start,bars[hi].end);
    score.setLoop(true);
    seek(lo);
  }
  let origin;
  graph.onpointerdown = e => {
    if (!bars.length || !e.isPrimary || e.button !== 0) return;
    graph.setPointerCapture(e.pointerId);
    origin = e.clientX;
    anchor = point(e);
  };
  graph.onpointermove = e => {
    if (anchor !== null && e.isPrimary && Math.abs(e.clientX-origin)>4) range(anchor,point(e));
  };
  graph.onpointercancel = reset;
  graph.onpointerup = e => {
    if (anchor === null || !e.isPrimary) return;
    const i = point(e);
    if (i === anchor && !e.shiftKey && Math.abs(e.clientX-origin)<=4) { reset(); seek(i); }
    else repeat(anchor,i);
    anchor = null;
  };
  graph.onkeydown = e => {
    if (!bars.length) return;
    if (e.key === 'Escape') return reset();
    if (e.key === 'Enter') { repeat(current,current); return; }
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = Math.max(0,Math.min(bars.length-1,current+(e.key === 'ArrowLeft' ? -1 : 1)));
    if (e.shiftKey) repeat(current,i);
    else { reset(); seek(i); }
  };
  score.on(refresh);
  score.ready.then(api => api?.playerPositionChanged.on(updateTime));
  score.ready.then(api => api?.playerFinished.on(() => {
    if (active && state.loop && faster.input.checked && state.speed < 1)
      score.setSpeed(Math.min(100, Math.round(state.speed * 100) + 5) / 100);
  }));
  reset();
  return { panel, views, follow, reset, destroy, open, name(label, detail=title) {
    heading.textContent=label;
    subtitle.textContent=detail;
  } };
}
