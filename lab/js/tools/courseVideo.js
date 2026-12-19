import { button, h, select } from '../ui/dom.js';
import { indexAt } from '../core/songmodel.js';
import { courseTiming, recordingEvents } from '../core/courseTiming.js';

const clock = t => {
  const tenths = Math.round(t*10);
  return Math.floor(tenths/600)+':'+((tenths%600)/10).toFixed(1).padStart(4,'0');
};
const row = (...children) => h('div',{class:'row'},children);
const action = (label,onClick) => button(label,{variant:'outline',onClick});

/** Transporte de vídeo independiente del sintetizador. Una memoria por ejercicio y toma. */
export function courseVideo(topic, score, ctx) {
  const panel = h('div',{class:'course-media','data-stage-dock':'controls'});
  let video, item, clip, key, prefs, timing, events=[], frame, last=-1, selected=0;
  let source, status, range, loop, mark, syncRow, start, reset, sync, speed;
  const save = () => ctx.storage.set(key,prefs);
  function remember() {
    if (!video?.readyState) return;
    prefs.position = video.ended ? 0 : video.currentTime;
    save();
  }
  function release() {
    cancelAnimationFrame(frame);
    if (!video) return;
    remember();
    const old = video;
    video = null;
    if (!old.paused) ctx.engine.notePlaying(topic.id,false);
    old.pause();
    old.removeAttribute('src');
    old.load();
  }
  ctx.onCleanup(release);
  window.addEventListener('pagehide',remember);
  ctx.onCleanup(()=>window.removeEventListener('pagehide',remember));

  function follow() {
    if (!video || score.state.playing) return;
    const t = video.currentTime;
    if (prefs.loop && !video.paused && t>=prefs.b) {
      video.currentTime = prefs.a;
      return;
    }
    const e = events[indexAt(events,t-(prefs.offset ?? 0))];
    const beat = e && t < e.end+(prefs.offset ?? 0) ? e.beat : -1;
    if (last===beat) return;
    if (beat<0) score.hideFollow();
    else if (!score.highlightBeat(beat)) return;
    last = beat;
  }
  function tick() {
    if (!video || video.paused) return;
    follow();
    frame = requestAnimationFrame(tick);
  }
  function updateTiming() {
    last=-1;
    score.hideFollow();
    events = !timing ? [] : prefs.offset!=null ? timing.manual : recordingEvents(timing.written,clip.anchors);
    start.hidden = !events.length;
    reset.hidden = prefs.offset==null;
    status.textContent = !item.file ? 'Lección en vídeo' : !timing ? 'Cargando partitura…'
      : prefs.offset!=null ? 'Ajuste manual guardado' : events.length ? 'Sincronía del curso'
      : 'Pausa el vídeo y elige una nota o usa el inicio de la partitura.';
    sync.disabled = !timing;
    sync.textContent = selected ? 'Sincronizar nota '+(selected+1)+' aquí' : 'Sincronizar inicio aquí';
    follow();
  }
  function updateRange() {
    const valid = prefs.a!=null && prefs.b>prefs.a;
    if (!valid) prefs.loop=false;
    loop.disabled=!valid;
    loop.textContent = prefs.loop ? 'Salir del bucle' : 'Bucle A–B';
    range.textContent = [prefs.a,prefs.b].map(t=>t==null?'—':clock(t)).join(' → ');
    mark.hidden = prefs.mark==null;
    mark.textContent = 'Ir a '+clock(prefs.mark??0);
    save();
  }
  function open(take) {
    release();
    clip=take;
    key=topic.id+'-media-'+item.id+'-'+clip.key;
    prefs=ctx.storage.get(key,{});
    ctx.storage.set(topic.id+'-take-'+item.id,clip.key);
    const v = video = h('video',{controls:true,playsinline:true,preload:'metadata','aria-label':item.label});
    source.replaceChildren(v);
    const listen = (name,fn) => v.addEventListener(name,()=>{ if (video===v) fn(); });
    listen('loadedmetadata',()=>{
      if (prefs.position>0 && prefs.position<v.duration-2) v.currentTime=prefs.position;
      v.playbackRate=prefs.rate||1;
    });
    speed.value=String(prefs.rate||1);
    listen('ratechange',()=>{
      prefs.rate=v.playbackRate;
      speed.value=String(v.playbackRate);
      save();
    });
    listen('timeupdate',()=>{
      if (Math.abs(v.currentTime-(prefs.position??0))>=5) remember();
    });
    listen('error',()=>{status.textContent='Vídeo no disponible. Comprueba la carpeta del curso y el servidor local.';});
    listen('play',()=>{
      if (score.state.playing) score.pause();
      if (prefs.loop && (v.currentTime<prefs.a || v.currentTime>=prefs.b)) v.currentTime=prefs.a;
      ctx.engine.notePlaying(topic.id,true);
      cancelAnimationFrame(frame);
      tick();
    });
    listen('pause',()=>{
      cancelAnimationFrame(frame);
      remember();
      ctx.engine.notePlaying(topic.id,false);
    });
    listen('seeked',follow);
    v.src='/api/courses/'+topic.id+'/'+clip.key;
    updateRange();
    updateTiming();
  }
  function load(ex) {
    item=ex;
    timing=null;
    selected=0;
    source=h('div',{class:'course-screen'});
    const saved=ctx.storage.get(topic.id+'-take-'+ex.id,null);
    const first=ex.clips.find(c=>c.key===saved) ?? ex.clips.find(c=>c.anchors.length) ?? ex.clips[0];
    const takes=select(ex.clips.map((c,i)=>({
      value:c.key, label:ex.clips.length>1 ? (i+1)+' · '+c.label : c.label,
    })),first.key,
      k=>open(ex.clips.find(c=>c.key===k)),{'aria-label':'Toma de vídeo'});
    speed=select([0.25,0.5,0.7,0.75,0.9,1,1.25,1.5,2].map(value=>({value,label:'Vídeo '+Math.round(value*100)+' %'})),
      1,v=>{video.playbackRate=Number(v);},{'aria-label':'Velocidad del vídeo'});
    const collapse=action('Ocultar vídeo',()=>{
      source.hidden=!source.hidden;
      if (source.hidden) video.pause();
      panel.classList.toggle('is-collapsed',source.hidden);
      collapse.textContent=source.hidden?'Mostrar vídeo':'Ocultar vídeo';
    });
    const width=h('input',{type:'range',min:32,max:68,step:1,value:ctx.storage.get(topic.id+'-width',56),
      'aria-label':'Ancho del vídeo',title:'Ajustar el ancho del vídeo'});
    const resize=()=>panel.style.setProperty('--video-width',width.value+'%');
    resize();
    width.addEventListener('input',resize);
    width.addEventListener('change',()=>ctx.storage.set(topic.id+'-width',Number(width.value)));
    panel.classList.remove('is-collapsed');
    status=h('span',{class:'hint','aria-live':'polite'});
    range=h('span',{class:'hint'});
    start=action('Ir al ejercicio',()=>{video.currentTime=Math.max(0,events[0].t+(prefs.offset??0));});
    sync=action('Sincronizar aquí',()=>{
      const point=timing.manual.find(e=>e.beat===selected);
      if (!point) return;
      prefs.offset=video.currentTime-point.t;
      save();
      updateTiming();
    });
    reset=action('Restablecer',()=>{delete prefs.offset;selected=0;save();updateTiming();});
    syncRow=row(start,sync,reset);
    syncRow.hidden=!ex.file;
    loop=action('Bucle A–B',()=>{
      prefs.loop=!prefs.loop;
      if (prefs.loop) video.currentTime=prefs.a;
      updateRange();
    });
    mark=action('Ir a marca',()=>{video.currentTime=prefs.mark;});
    const controls=h('div',{class:'stack course-transport'},
      row(takes,speed,collapse),status,syncRow,
      row(action('Fijar A',()=>{prefs.a=video.currentTime;if(prefs.b<=prefs.a)delete prefs.b;updateRange();}),
        action('Fijar B',()=>{prefs.b=video.currentTime;prefs.a??=0;updateRange();}),loop,range),
      row(action('Guardar marca',()=>{prefs.mark=video.currentTime;updateRange();}),mark),
      h('label',{class:'course-width hint'},'Ancho del vídeo ',width));
    panel.replaceChildren(source,controls);
    open(first);
  }
  return {
    panel,load,
    ready(){timing=courseTiming(score.state);updateTiming();},
    playing(on){if (on) {video?.pause();last=-1;score.hideFollow();}},
    choose(beat){
      if (!timing || !video?.paused || score.state.playing) return;
      selected=beat;
      sync.textContent='Sincronizar nota '+(beat+1)+' aquí';
      const hits=events.filter(e=>e.beat===beat);
      if (hits.length) {
        const offset=prefs.offset??0;
        const closest=hits.reduce((a,b)=>Math.abs(a.t+offset-video.currentTime)<=Math.abs(b.t+offset-video.currentTime)?a:b);
        video.currentTime=Math.max(0,closest.t+offset);
      }
      score.highlightBeat(beat);
    },
  };
}
