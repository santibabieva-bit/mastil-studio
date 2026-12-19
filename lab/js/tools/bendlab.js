import { TUNINGS, midiName, midiToFreq, prettyNote } from '../core/music.js';
import { dateKey } from '../core/practice.js';
import { recordAttempt } from '../core/learning.js';
import { gestures, gesturePlan, evaluateGesture } from '../core/expression.js';
import { practiceMic } from '../audio/academyMic.js';
import { button, h, field, select, toggle } from '../ui/dom.js';
import { header } from './common.js';
import { createAnimBoard } from '../ui/animboard.js';

const tuning = TUNINGS.standard.midi;
const note = midi => prettyNote(midiName(midi));
const options = obj => Object.entries(obj).map(([value,label]) => ({value,label}));
const range = (n, start = 1) => Array.from({length:n}, (_,i) => i + start);
const knob = (v, min, max, fallback) => Number.isInteger(+v) && +v >= min && +v <= max ? +v : fallback;

function graph(plan, points = []) {
  const ref = range(801,0).map(i => ({ t: i * plan.duration / 800, c: plan.at(i * plan.duration / 800) }));
  const low = Math.min(0,...ref.map(x=>x.c)) - 45;
  const high = Math.max(0,...ref.map(x=>x.c)) + 45;
  const x = t => 45 + t * 735 / plan.duration;
  const y = c => 175 - 150 * (c-low)/(high-low);
  const line = list => list.map(p => x(p.t).toFixed(1)+','+y(p.c).toFixed(1)).join(' ');
  const el = h('div');
  const grid = [];
  for (let c = Math.ceil(low/50)*50; c<high; c+=50) {
    if (high-low > 380 && c%100) continue;
    grid.push(`<text x="0" y="${y(c)+4}" fill="currentColor" font-size="13">${c}</text><path d="M40 ${y(c)}H780" stroke="currentColor" opacity=".14"/>`);
  }
  el.innerHTML = `<svg style="width:100%;display:block" viewBox="0 0 800 200" role="img" aria-label="Altura en cents respecto al traste de partida">${grid.join('')}
    ${plan.phases.map(p=>`<path d="M${x(p.start)} 12V180" stroke="currentColor" opacity=".25" stroke-dasharray="4 5"/>`).join('')}
    <g fill="none" stroke-linejoin="round"><polyline stroke="#3389d9" stroke-width="4" points="${line(ref)}"/>
    <polyline stroke="#ec8229" stroke-width="2.5" points="${line(points.filter(p=>p.t<=plan.duration))}"/></g>
    <line y1="8" y2="183" x1="45" x2="45" stroke="currentColor" opacity=".6"/></svg>`;
  const cursor = el.querySelector('line');
  return {el, move(t) { cursor.setAttribute('transform', 'translate('+(x(t)-45)+' 0)'); }};
}

function mount(root, ctx) {
  const { engine, storage, params:p } = ctx;
  const cfg = {
    kind: Object.hasOwn(gestures,p.kind) ? p.kind : storage.get('gesture-kind','bend'),
    string: knob(p.s,0,5,storage.get('bend-string',1)), fret: knob(p.f,1,17,storage.get('bend-fret',8)),
    amount: [.25,.5,1,2,3,4].includes(+p.amount) ? +p.amount : 2,
    width: knob(p.w,15,200,60), cycles: knob(p.r,1,4,2), bpm: knob(p.bpm,40,160,70),
    profile: ['above','center','below'].includes(p.profile) ? p.profile : 'above',
    beats: [.5,1,2].includes(+p.beats) ? +p.beats : 1,
  };
  const mic = practiceMic(ctx);
  let frame, tone, disposed = false, generation = 0;
  function silence() {
    generation++;
    cancelAnimationFrame(frame);
    tone?.stop(engine.time);
    tone = null;
  }
  ctx.onCleanup(()=>{ disposed = true; silence(); });
  const stage = h('div',{class:'stack'});
  root.append(header('Expresión', 'Bends y vibrato', 'Imita la curva azul. El micrófono dibuja tu toma en naranja y compara cada fase. Usa una cuerda, sonido limpio y auriculares.'), stage);
  function draw() {
    silence();
    mic.stop();
    const {kind} = cfg;
    const finger = ['hammer','hammerOpen','pull','legato','trill','slide','slideDown','slideVib','slideBend','grace','chain','double'].includes(kind);
    const plain = ['vibrato','delayed','grow','swell','dynamics','accent'].includes(kind);
    if (finger && cfg.amount < 1) cfg.amount = 1;
    if (kind === 'phrase'||kind==='bendPull') cfg.fret = Math.max(3,cfg.fret);
    if (kind==='hammerOpen') cfg.fret=0;
    else if (!cfg.fret) cfg.fret=5;
    if (plain || kind==='slideVib') cfg.profile='above';
    const plan = gesturePlan(cfg);
    const wave = plan.phases.some(p=>p.wave);
    const start = tuning[cfg.string]+cfg.fret;
    const base = midiToFreq(start);
    const toHz = c => base*2**(c/1200);
    const params = {kind,s:cfg.string,f:cfg.fret,bpm:cfg.bpm,beats:cfg.beats,...(!plain && {amount:cfg.amount}),...(wave && {w:cfg.width,r:cfg.cycles,profile:cfg.profile})};
    const controls = h('fieldset',{class:'grid-2',style:'border:none;padding:0;margin:0;min-width:0'});
    function control(key,label,list) {
      controls.append(field(label,select(list,cfg[key],v=>{
        cfg[key] = typeof cfg[key] === 'number' ? +v : v;
        storage.set('gesture-kind',cfg.kind);
        storage.set('bend-string',cfg.string);
        storage.set('bend-fret',cfg.fret);
        draw();
      })));
    }
    control('kind','Ejercicio',options(gestures));
    control('string','Cuerda',tuning.map((m,i)=>({value:i,label:(i+1)+'ª · '+note(m)})));
    if(kind!=='hammerOpen') control('fret','Traste inferior',range(17).filter(f=>!['phrase','bendPull'].includes(kind)||f>=3));
    if (!plain) control('amount',finger?'Distancia en trastes':'Subida en semitonos',finger?[1,2,3,4]:[.25,.5,1,2,3,4]);
    control('bpm','Tempo en bpm',[...new Set([...range(25,0).map(i=>40+i*5),cfg.bpm])].sort((a,b)=>a-b));
    if (!['vibrato','grow','swell'].includes(kind)) control('beats','Pulsos por transición o nota',[.5,1,2]);
    if (wave) {
      control('cycles','Ciclos por pulso',[1,2,3,4]);
      control('width','Recorrido total en cents',range(38,3).map(i=>5*i));
      if(!plain && kind!=='slideVib') control('profile','Oscilación',options({above:'Por encima',center:'Centrada',below:'Por debajo'}));
    }
    const board = createAnimBoard({tuning,from:Math.max(0,cfg.fret-3),to:Math.min(24,cfg.fret+6),title:gestures[kind]});
    let fingers=storage.get('expression-hand',false);
    let currentFret=cfg.fret;
    function showFingers(){
      if (!fingers) { board.fingers(null); return; }
      const first=Math.max(1,finger?cfg.fret:cfg.fret-2);
      const position=Math.max(first,currentFret-3);
      board.fingers(range(4).map(i=>({s:cfg.string,f:position+i-1,finger:i,down:position+i-1===currentFret})));
    }
    controls.append(toggle('Mano orientativa en 3D',fingers,v=>{fingers=v;storage.set('expression-hand',v);showFingers();}));
    const chart = graph(plan);
    const plot = h('div',{},chart.el);
    const status = h('strong',{'aria-live':'polite'},'Escucha el modelo antes de grabar.');
    const results = h('div',{class:'stack'});
    const actions = h('div',{class:'row','data-stage-dock':'controls'});
    const title = gestures[kind]+' · '+(cfg.string+1)+'ª, traste '+cfg.fret+' · '+cfg.bpm+' bpm'+(plain?'':' · '+cfg.amount+' st')+(wave?' · '+cfg.width+' ¢ · '+plan.hz.toFixed(1)+' Hz':'');
    const profiles = wave ? h('div',{class:'row'},...[
      ['Sutil',60,2,20],['Lento y amplio',75,2,100],['Regular',90,3,60],['Rápido',105,4,50],
    ].map(([label,bpm,cycles,width])=>button(label,{onClick:()=>{
      if(controls.disabled)return;
      Object.assign(cfg,{bpm,cycles,width});
      draw();
    }}))) : null;
    const steps = plan.phases.map(p=>p.name+' '+(p.weight?Math.round(p.weight*100)+'%':p.wave ? plan.hz.toFixed(2)+' Hz' : (p.to%100 ? p.to+' ¢' : note(start+p.to/100)))+' ('+(p.end-p.start).toFixed(2)+' s)');
    function show(t) {
      const c = plan.at(t);
      const sliding = kind==='slideBend'||kind==='slideVib';
      const f = finger || c < -150 ? cfg.fret+Math.round(sliding?Math.min(c/100,cfg.amount):c/100) : cfg.fret;
      if (f!==currentFret || t===0) {currentFret=f;showFingers();}
      board.dots([{key:'hand',s:cfg.string,f,label:String(f),fill:'#3389d9'}]);
      if (!finger || sliding) board.bendString(cfg.string,f,Math.max(0,c/100-(f-cfg.fret)),{label:Math.round(c)+' ¢'});
      chart.move(t);
      status.textContent = plan.phases.find(p=>p.end>t)?.name ?? 'Fin del modelo';
    }
    show(0);
    function lock(v) {
      controls.disabled = v;
      for (const b of actions.querySelectorAll('button')) b.disabled = v;
    }
    async function demo() {
      silence();
      const id = generation;
      await engine.ensure();
      if (id!==generation) return;
      plot.replaceChildren(chart.el);
      const t0 = engine.time+.04;
      if(!plan.phases[0].weight) {
        tone = engine.sustain(toHz(plan.at(0)),t0,{type:'triangle',vol:.23});
        for (let i=1;i<=Math.ceil(plan.duration*100);i++) {
          const t = Math.min(plan.duration,i/100);
          tone.ramp(toHz(plan.at(t)),t0+t);
        }
        tone.stop(t0+plan.duration);
      }
      let step=0;
      const tick = ()=>{
        const t = Math.max(0,engine.time-t0);
        if(plan.phases[step]?.weight && t>=plan.phases[step].start) {
          const p=plan.phases[step++];
          engine.pluck(start,engine.time+.01,{dur:p.end-p.start,vel:p.weight});
        }
        show(Math.min(t,plan.duration));
        if(t<plan.duration) frame=requestAnimationFrame(tick);
        else tone=null;
      };
      tick();
    }
    async function record() {
      silence();
      lock(true);
      results.replaceChildren();
      plot.replaceChildren(chart.el);
      let origin;
      try {
        status.textContent='Esperando permiso de micrófono…';
        const track = await mic.capture(plan.duration+.65,(t,freq)=>{
          if(t<0) { status.textContent='Prepárate… '+Math.ceil(-t); return; }
          if (freq && origin == null) origin=t;
          if (origin == null) status.textContent='¡Toca ahora!';
          else show(Math.min(t-origin,plan.duration));
          if(freq) status.textContent+=' · '+Math.round(1200*Math.log2(freq/base))+' ¢';
        });
        if(!track || disposed) return;
        const a = evaluateGesture(plan,track,base);
        plot.replaceChildren(graph(plan,a.points).el);
        status.textContent = a.valid ? a.score+'/100 · '+(a.score>=85?'Repite sin mirar la guía.':'Practica esta fase · '+a.worst.name) : 'Toma incompleta. Repite sosteniendo la última nota.';
        results.append(button('Oír mi toma',{onClick:()=>{silence();mic.play();}}),
          ...a.rows.map(row=>h('div',{class:'stack'},h('strong',{},row.name+' · '+row.score+'/100'),
            h('progress',{value:row.score,max:100,style:'width:100%'}), h('span',{class:'hint'},row.detail))));
        if (a.valid) {
          const list=storage.get('pitch-history',[]);
          const score=a.score;
          storage.set('pitch-history',[...list,{date:dateKey(),kind:plain?'vibrato':finger?'legato':'bend',score,params}].slice(-80));
          const row=recordAttempt(storage,{score,source:'Micrófono',seconds:plan.duration,title,route:['bendlab',params]});
          results.append(h('p',{},'Próximo repaso · '+row.due));
          ctx.logSeconds(plan.duration);
        }
      } catch {
        status.textContent='No he podido completar la toma. Comprueba el micrófono y sus permisos.';
      } finally { lock(false); }
    }
    const ref = c => async()=>{silence();await engine.ensure();if(!disposed)engine.referenceTone(toHz(c),1.2);};
    actions.append(button('▶ Modelo',{attrs:{'data-stage-play':'1'},onClick:demo}),button('Origen',{onClick:ref(plan.at(0))}),
      button('Destino',{onClick:ref(plan.at(plan.duration))}),button('Grabar intento',{variant:'accent',onClick:record}));
    stage.replaceChildren(h('section',{class:'panel stack'},controls,
      profiles,h('p',{class:'hint'},steps.join(' → ')),board.el,plot,actions,status,
      h('p',{class:'hint'},'Curvas en cents. La grabación se conserva solo en memoria hasta cambiar de ejercicio o salir. La medición estima altura y tiempo, no identifica el dedo ni la técnica física.'),
      results,h('div',{class:'row'},button('Academia',{onClick:()=>ctx.go('academy',{area:'expression'})}),
      button('Entrenar con clic',{onClick:()=>ctx.go('vibrato',params)}))));
  }
  draw();
}

export default { id:'bendlab',title:'Bends y vibrato',group:'ears',icon:'∿',summary:'Mide con el micrófono la afinación de tus bends y la velocidad y amplitud del vibrato.',isNew:true,mount };
