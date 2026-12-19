import { lessons, board, phrase, degrees, intervals, sol, correction } from './course.js';
import { ROOT_OPTIONS, qualityOptions, SHARP_NAMES, createNoteCollection } from './theory.js';
import { engine } from '../lab/js/audio/engine.js';
import { startNoteListener } from '../lab/js/audio/notelisten.js';
import { TOOL_BY_ID } from '../lab/js/tools/index.js';
import { roleColors, degreeIndex } from '../lab/js/ui/appearance.js';

const followUps = ['neckgames','ear','triadmotion','callresponse','navigator',
  'cagedlayers','theorymotion','chordchanges','jam','phrasestudio'];

const $ = id => document.getElementById(id);
if (window !== window.top) document.body.classList.add('embedded');
const modes = [...$('modes').children];
const editor = document.querySelector('.workspace');
const key = 'studio:course:1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
const stats = saved.stats ?? {};
const presets = saved.presets ?? [];
let index = lessons[saved.index] ? saved.index : 0;
let mode = 0, hidden = false, cells, scale, line, cursor, misses, playing = false;
let timer, closeMic, generation = 0, micPending = false;
const lesson = () => lessons[index];
const practicing = () => mode === 2;
const exercise = () => $('exercise').selectedIndex;
const ear = () => practicing() && exercise() === 1;
const button = (label, action) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = action;
  return b;
};
function save() {
  try { localStorage.setItem(key, JSON.stringify({index,stats,presets,skin:$('skin').value})); }
  catch { $('result').textContent = 'El navegador no permite guardar el progreso local.'; }
}
function appearance() {
  document.body.dataset.skin = $('skin').value;
}
$('skin').value = saved.skin || 'Studio';
try { $('skin').value = localStorage.getItem('lab:studio-look') || $('skin').value; } catch {}
appearance();
$('skin').onchange = () => {
  try { localStorage.setItem('lab:studio-look',$('skin').value); } catch {}
  appearance(); save();
};
document.addEventListener('studio-look',e=>{
  $('skin').value=e.detail;
  appearance();
});
window.addEventListener('storage',e=>{
  if(e.key==='lab:interval-colors') draw();
  if(e.key==='lab:studio-look' && e.newValue) {
    $('skin').value=e.newValue;
    appearance();
  }
});
lessons.forEach((l,i)=>$('chapter').add(new Option((i+1)+'. '+l.title,i)));
ROOT_OPTIONS.forEach(o=>$('key').add(new Option(sol(o.value)+' · '+o.label,o.value)));
$('compare').add(new Option('Comparar con…',''));
qualityOptions('scale').forEach(o=>{
  $('scale').add(new Option(o.label,o.id));
  $('compare').add(new Option(o.label,o.id));
});
for(let i=0;i<=10;i++) $('zone').add(new Option('Trastes '+i+'–'+(i+5),i));
$('zone').add(new Option('Todo el mástil','all'));
function showPresets() {
  $('presets').replaceChildren(new Option('Mis vistas',''));
  presets.forEach((p,i)=>$('presets').add(new Option(p.title,i)));
}
showPresets();
const fields = ['key','scale','zone','layer','labels','compare'];
$('savePreset').onclick = () => {
  const values = fields.map(id=>$(id).value);
  if (!presets.some(p=>p.values.join()===values.join())) {
    presets.unshift({values,title:values[0]+' · '+$('scale').selectedOptions[0].text+' · '+values[3]+' · '+values[2]});
    save(); showPresets();
  }
  $('result').textContent='Vista guardada en este navegador.';
};
$('presets').onchange = e => {
  const p = presets[e.target.value];
  if (p) { fields.forEach((id,i)=>$(id).value=p.values[i]??''); render(); }
};
function changeMode(next) {
  stop();
  mode = next;
  document.dispatchEvent(new CustomEvent('studio-mode',{detail:mode}));
  modes.forEach((b,i)=>b.setAttribute('aria-pressed',i===mode));
  editor.hidden = mode!==3;
  $('school').hidden = mode===3;
  document.body.classList.toggle('editing',mode===3);
  if (mode===3) return;
  if (mode===1) {
    $('key').value=lesson().root;
    $('scale').value=lesson().quality;
    $('zone').value=lesson().start;
    $('layer').selectedIndex=0;
    $('compare').selectedIndex=0;
  }
  render();
}
modes.forEach((b,i)=>b.onclick=()=>changeMode(i));
$('editScale').onclick=()=>{
  changeMode(3);
  $('reset').click();
  for (const [id,source] of [['root','key'],['quality','scale']]) {
    $(id).value=$(source).value;
    $(id).dispatchEvent(new Event('change'));
  }
};
function selectLesson(i) {
  index=i;
  $('exercise').selectedIndex=0;
  save(); changeMode(0);
  window.scrollTo(0,0);
}
$('chapter').onchange=e=>selectLesson(+e.target.value);
$('today').onclick=()=>{
  const due=lessons.findIndex((_,i)=>stats[i]?.due<=Date.now());
  const next=lessons.findIndex((_,i)=>!stats[i]?.done);
  selectLesson(due>=0?due:next>=0?next:index);
};
for(const id of ['key','scale','layer','zone','exercise','direction','compare']) $(id).onchange=render;
$('labels').onchange=draw;
$('hideNotes').onclick=()=>{ hidden=!hidden; draw(); };
$('tempo').oninput=()=>$('speed').value=$('tempo').value;
$('tabs').onclick=()=>{
  $('tabline').hidden=!$('tabline').hidden;
  $('tabs').setAttribute('aria-expanded',!$('tabline').hidden);
};
$('focusMode').onclick=async()=>{
  if(document.fullscreenElement) return document.exitFullscreen();
  try { await $('school').requestFullscreen(); }
  catch {
    const active=$('school').classList.toggle('focused');
    $('focusMode').textContent=active?'Salir':'⛶ Concentración';
  }
};
document.onfullscreenchange=()=>$('focusMode').textContent=document.fullscreenElement?'Salir':'⛶ Concentración';
document.addEventListener('keydown',e=>{ if(e.key==='Escape') $('school').classList.remove('focused'); });

function progress() {
  const done=lessons.filter((_,i)=>stats[i]?.done).length;
  $('progress').textContent='Tu recorrido  ·  '+done+' de '+lessons.length+' lecciones superadas';
  $('steps').replaceChildren(...lessons.map((l,i)=>{
    const s=stats[i];
    const review=s?.due<=Date.now()?' · Repasar':s?.done?' · ✓':'';
    const b=button((i+1)+'. '+l.title+review,()=>selectLesson(i));
    b.setAttribute('aria-current',i===index);
    return b;
  }));
}
function render() {
  stop();
  const exploring=mode===1, l=lesson();
  $('chapter').value=index;
  $('chapter').hidden=exploring;
  $('explore').hidden=!exploring;
  $('exercise').hidden=!practicing();
  $('result').classList.toggle('practice-feedback',practicing());
  $('direction').hidden=practicing();
  $('result').textContent='';
  hidden=practicing() && [1,2].includes(exercise());
  $('tabline').hidden=true;
  $('tabs').setAttribute('aria-expanded',false);
  $('tabs').hidden=hidden;
  const full=exploring && $('zone').value==='all';
  const config=exploring?{root:$('key').value,quality:$('scale').value,start:full?0:+$('zone').value}:l;
  ({scale,cells}=board(config,full?16:undefined));
  if(exploring) {
    const minor=scale.notes.some(n=>n.interval===3);
    const filter=[null,[0],[0,7],[0,minor?3:4,7],minor?[0,3,5,7,10]:[0,2,4,7,9]][$('layer').selectedIndex];
    if(filter) cells.forEach(c=>c.visible &&= filter.includes(c.interval));
  }
  line=phrase(cells,exploring?null:l.path);
  if(practicing() && exercise()===3) {
    const weak=stats[index]?.weak || {};
    const review=line.filter(c=>weak[c.midi]).sort((a,b)=>weak[b.midi]-weak[a.midi]);
    if(review.length) line=[...new Set(review)];
    else $('result').textContent='Sin errores pendientes. Repasa la frase completa.';
  }
  if(!practicing()) {
    if($('direction').selectedIndex===1) line.reverse();
    if($('direction').selectedIndex===2) line.push(...line.slice(0,-1).reverse());
  }
  cursor=misses=0;
  $('eyebrow').textContent=exploring?'Explorar  /  Afinación estándar':(practicing()?'Práctica':'Lección')+'  '+String(index+1).padStart(2,'0')+' / 10   ·   '+sol(l.root)+' '+scale.quality.label.toLowerCase();
  $('subject').textContent=exploring?scale.title:l.title;
  const tool=TOOL_BY_ID[exploring?'navigator':followUps[index]];
  $('transfer').textContent='Practica con '+tool.title+' →';
  $('transfer').href='./lab/#/'+tool.id;
  $('why').textContent=exploring?'Cada traste sube un semitono. Desde '+sol(scale.root.name)+', esta escala usa las distancias '+scale.notes.map(n=>n.interval).join(', ')+' en semitonos. Las capas muestran solo las notas compartidas con la escala.':l.why;
  $('apply').textContent=exploring?'Elige una cuerda. Localiza la tónica y canta la nota siguiente antes de pulsarla. Cambia la tonalidad y repite el dibujo.':l.apply;
  $('step').textContent=exploring?'Laboratorio de intervalos':'Prueba en tu guitarra';
  $('guide').textContent=exploring?'Pulsa cualquier traste para escuchar su distancia a la tónica. Cambia la capa para aislar las notas que quieres estudiar.':l.guide;
  if(exploring && $('compare').value) {
    const other=createNoteCollection(config.root,'scale',$('compare').value);
    const names=notes=>notes.map(n=>sol(n.name)).join(', ') || 'ninguna';
    const shared=scale.notes.filter(n=>other.noteByPc.has(n.pc));
    const removed=scale.notes.filter(n=>!other.noteByPc.has(n.pc));
    const added=other.notes.filter(n=>!scale.noteByPc.has(n.pc));
    $('guide').textContent='Al pasar a '+other.quality.label.toLowerCase()+' se mantienen '+names(shared)+'. Salen '+names(removed)+'. Entran '+names(added)+'.';
  }
  $('actions').replaceChildren();
  if(practicing()) challenge();
  else if(exploring) {
    $('actions').append(button('Escuchar juntas',()=>sound([...new Set(line.map(c=>c.pc))].map(pc=>48+scale.root.pc+(pc-scale.root.pc+12)%12))));
  } else {
    const test=button('Practicar esta frase →',()=>changeMode(2));
    test.className='primary';
    $('actions').append(test,button('Explorar escala',()=>changeMode(1)));
  }
  draw(); progress();
}
function draw() {
  const count=cells.length/6;
  const neck=$('neck');
  neck.style.setProperty('--count',count);
  neck.replaceChildren();
  $('hideNotes').setAttribute('aria-pressed',hidden);
  $('hideNotes').textContent=hidden?'Mostrar pistas':'Ocultar pistas';
  const tones=scale.notes.filter(n=>cells.some(c=>c.visible && c.pc===n.pc));
  $('tones').replaceChildren(...tones.map(n=>{
    const b=button(sol(n.name)+' · '+degrees[n.interval],()=>sound([48+scale.root.pc+n.interval]));
    b.dataset.role=n.isRoot?'root':'tone';
    return b;
  }));
  const label=text=>{ const span=document.createElement('span'); span.textContent=text; neck.append(span); };
  label('');
  for(const c of cells.slice(0,count)) label(c.fret || 'Aire');
  for(const c of cells) {
    if(c.fret===cells[0].fret) label(['','Mi','Si','Sol','Re','La','Mi'][c.string]);
    const b=button('',()=>choose(c));
    c.element=b;
    b.style.setProperty('--gauge',(0.75+c.string*0.42)+'px');
    b.setAttribute('aria-label',c.string+'ª cuerda, traste '+c.fret+(hidden?'':', '+sol(c.name)));
    if(c.visible && !hidden) {
      const dot=document.createElement('span');
      const finger=c.fret===0?'0':1+(c.fret-Math.max(1,cells[0].fret))%4;
      dot.textContent=[sol(c.name),c.name,degrees[c.interval],finger,c.fret,''][$('labels').selectedIndex];
      dot.dataset.role=c.interval?'tone':'root';
      if(document.documentElement.hasAttribute('data-intervals')) {
        dot.style.background=roleColors[degreeIndex[c.interval]];
        dot.style.color='#101522';
      }
      b.append(dot);
    }
    neck.append(b);
  }
  $('readout').textContent=$('labels').selectedIndex===3?'Dedos orientativos por bloques de cuatro trastes. 1 índice · 2 medio · 3 anular · 4 meñique.':hidden?'Pistas ocultas · Pulsa un traste para comprobarlo.':'Ámbar = tónica  ·  Primera cuerda arriba, sexta abajo  ·  Pulsa un traste para escucharlo';
  $('tabline').replaceChildren(...line.map(c=>{
    const col=document.createElement('span');
    col.textContent=[1,2,3,4,5,6].map(s=>s===c.string?c.fret:'─').join('\n');
    return col;
  }));
}

function mark(c,i) {
  document.querySelectorAll('#school .sounding').forEach(el=>el.classList.remove('sounding'));
  if(!c) return;
  c.element.classList.add('sounding');
  const col=$('tabline').children[i];
  if(col) col.classList.add('sounding');
  for(const el of [c.element,col]) {
    if(!el) continue;
    const scroller=el.closest('#scrollneck,#tabline');
    const x=el.getBoundingClientRect().left-scroller.getBoundingClientRect().left;
    if(x<0 || x+el.offsetWidth>scroller.clientWidth) scroller.scrollLeft+=x-scroller.clientWidth/2;
  }
  $('readout').textContent=sol(c.name)+' · '+intervals[c.interval]+' · '+c.string+'ª cuerda · traste '+c.fret;
}
function stop() {
  if(playing) document.dispatchEvent(new CustomEvent('studio-audio',{detail:false}));
  generation++;
  clearInterval(timer);
  engine.clearQueue();
  playing=false;
  $('play').textContent='▶ Escuchar';
  closeMic?.(); closeMic=null; micPending=false;
  if($('mic')) $('mic').textContent='Usar micrófono';
  mark();
}
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{ if(document.hidden) stop(); });
async function sound(midis) {
  stop();
  const id=generation;
  try {
    await engine.ensure();
    if(id===generation) engine.strum(midis,engine.time+0.01);
  } catch { $('result').textContent='No se pudo iniciar el audio.'; }
}
$('play').onclick=async()=>{
  if(playing) return stop();
  stop();
  const id=generation;
  playing=true;
  document.dispatchEvent(new CustomEvent('studio-audio',{detail:true}));
  $('play').textContent='■ Parar';
  try { await engine.ensure(); }
  catch { stop(); $('result').textContent='Audio no disponible.'; return; }
  if(id!==generation) return;
  let next=engine.time+0.05, i=0, beat=0;
  function schedule() {
    if(engine.time+0.1<next) return;
    if(i===line.length) {
      if($('loop').checked) i=0;
      else { if(engine.time>=next) stop(); return; }
    }
    const duration=60/+$('tempo').value, j=i++, c=line[j];
    if($('clickTrack').checked) engine.click(next,{accent:beat%4===0,vol:0.45});
    if($('base').checked) {
      if(beat%2===0) engine.bass(36+(mode!==1 && index===7 && j>=4?9:scale.root.pc),next,duration*1.6,0.5);
      engine.drum(beat%2?'snare':'kick',next,0.28);
    }
    engine.pluck(c.midi,next,{dur:duration*0.9});
    engine.at(next,()=>mark(c,j));
    beat++; next+=duration;
  }
  schedule(); timer=setInterval(schedule,25);
};
function choose(c) {
  sound([c.midi]);
  mark(c);
  if(practicing() && cursor<line.length) answer(c.midi,c.string);
}
function challenge() {
  const c=line[cursor];
  $('step').textContent='Nota '+(cursor+1)+' de '+line.length+' · '+misses+(misses===1?' fallo':' fallos');
  $('guide').textContent=ear()?'Escucha la referencia y encuentra esa altura en la '+c.string+'ª cuerda.':
    exercise()===2?'Repite la frase sin pistas. Ahora toca la '+c.string+'ª cuerda.':
    'Busca '+sol(c.name)+' en la '+c.string+'ª cuerda. '+(c.fret?'Toca el traste '+c.fret+'.':'Toca al aire.');
  if(!$('mic')) {
    const mic=button('Usar micrófono',listen);
    mic.id='mic';
    $('actions').append(button('Oír referencia',()=>sound([line[cursor].midi])),mic);
  }
}
async function listen() {
  if(closeMic || micPending) return stop();
  stop();
  const id=generation;
  micPending=true;
  $('mic').textContent='Cancelar';
  try {
    await engine.ensure();
    if(id!==generation) return;
    const close=await startNoteListener(engine,{source:'mic',onNote:midi=>{
      if(id===generation && cursor<line.length) answer(midi);
    }});
    if(id!==generation) return close();
    closeMic=close;
    $('mic').textContent='Apagar micrófono';
    $('result').textContent='Escuchando la altura. Toca una nota cada vez y apágala antes de repetir.';
  } catch {
    if(id===generation) { stop(); $('result').textContent='Micrófono no disponible. Puedes responder en el mástil.'; }
  }
}
function answer(midi,string) {
  const target=line[cursor];
  const s=stats[index]??={weak:{}};
  const feedback=$('result');
  if(midi!==target.midi || (string && string!==target.string)) {
    misses++;
    s.weak[target.midi]=(s.weak[target.midi]||0)+1;
    const hint=string && string!==target.string
      ? 'Vuelve a la '+target.string+'ª cuerda. Cuenta desde la más fina.'
      : correction(target.midi-midi);
    feedback.textContent='Has tocado '+sol(SHARP_NAMES[midi%12])+'. '+hint;
    save(); challenge(); return;
  }
  mark(target,cursor);
  if(exercise()===3 && s.weak[midi]) s.weak[midi]--;
  cursor++;
  feedback.textContent='Bien · '+sol(target.name)+' · '+intervals[target.interval];
  if(cursor<line.length) { challenge(); save(); return; }
  stop();
  if(exercise()!==3) {
    s.done=true;
    s.streak=misses?0:(s.streak||0)+1;
    s.due=Date.now()+86400000*(misses?1:Math.min(14,2**s.streak));
  }
  save(); progress();
  $('step').textContent='Recorrido completo';
  $('guide').textContent=lesson().apply;
  feedback.textContent=line.length+(line.length===1?' acierto · ':' aciertos · ')+misses+(misses===1?' fallo. ':' fallos. ')+(s.due?'Repaso sugerido el '+new Date(s.due).toLocaleDateString('es-ES'):'');
  $('actions').replaceChildren(button('Repetir',render),button(index===9?'Volver al inicio':'Siguiente lección →',()=>selectLesson((index+1)%lessons.length)));
}
const initialMode = Number(new URLSearchParams(location.search).get('mode'));
changeMode(modes[initialMode] ? initialMode : 0);
