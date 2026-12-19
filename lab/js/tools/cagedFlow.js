import { buildFlow, degrees, flowTex, keys, materials, modes, routine, stringGroups, tuning } from '../core/cagedFlow.js';
import { Transport } from '../audio/transport.js';
import { createAnimBoard } from '../ui/animboard.js';
import { createScore, scoreToolbar } from '../ui/score.js';
import { button, field, h, select, toggle } from '../ui/dom.js';
import { header } from './common.js';

const id='caged-flow', title='CAGED Flow';
const summary='Conecta las cinco formas con slides en las seis cuerdas. Arpegio, pentatónica y escala mayor.';
const colors=['','#c43341','#148359','#c55a11','#2169c3','#ae7900','#148359','#2169c3'];
const names=['C D E F G A B','D♭ E♭ F G♭ A♭ B♭ C','D E F♯ G A B C♯','E♭ F G A♭ B♭ C D','E F♯ G♯ A B C♯ D♯',
  'F G A B♭ C D E','F♯ G♯ A♯ B C♯ D♯ E♯','G A B C D E F♯','A♭ B♭ C D♭ E♭ F G','A B C♯ D E F♯ G♯','B♭ C D E♭ F G A','B C♯ D♯ E F♯ G♯ A♯'].map(s=>s.split(' '));
const row=(...els)=>h('div',{class:'row'},els);
const panel=(...els)=>h('section',{class:'panel stack'},els);
const hint=text=>h('p',{class:'hint'},text);
const options=obj=>Object.entries(obj).map(([value,label])=>({value,label}));
const btn=(label,onClick)=>button(label,{variant:'outline',onClick});
const groupLabel=set=>set.map(s=>(Number(s)+1)+'ª').join(' + ');
const defaults={mode:'links',material:'triad',root:2,shape:'all',strings:1,group:'all',pure:false,down:false,bpm:60,loop:false,
  count:true,click:true,labels:'degree',rise:0,rounds:3};
const guide={
  diagonal:'Haz el slide entre la cuarta y la quinta corchea. Mantén el dedo apoyado y evita volver a pulsar la cuerda al llegar.',
  vertical:'Toca de grave a agudo dentro de cada forma. Identifica su tónica antes de cambiar de posición.',
  links:'Practica cada cambio de forma en las seis cuerdas, de la 1ª a la 6ª. Pulsa el nombre del enlace para aislar las seis frases o el número de cuerda para tocar una sola.',
  horizontal:'Recorre las cinco formas antes de cambiar de cuerda o grupo. En cada enlace desliza el mismo dedo en cada cuerda del grupo. Pulsa una fila o un tramo para aislarlo.',
  return:'Recorre las seis conexiones. A la vuelta cambia el orden de las notas alrededor del slide.',
  layers:'Cuatro compases por forma. Arpegio, pentatónica, escala y una frase de enlace con el material elegido.',
  improv:'Improvisa sobre el acorde de fondo. La partitura propone una frase, pero solo sonarán los slides y la resolución. Llega a cada enlace a tiempo.',
};

function mount(root,ctx) {
  const {engine,storage}=ctx;
  const saved=storage.get(id,{});
  const cfg={...defaults,...saved};
  delete cfg.string;
  if(saved.strings==null && saved.mode==='diagonal')cfg.mode='links';
  const transport=new Transport(engine,id);
  const board=createAnimBoard({tuning,from:1,to:19,title});
  board.el.classList.add('flow-board');
  const controls=row(), help=hint(''), route=row(), legend=row(), sheet=h('div');
  const heading=h('strong',{'data-stage-hud':'chord'}), detail=h('span',{'data-stage-hud':'caption'});
  const pulse=h('span',{class:'pill'}), lesson=hint('');
  const score=createScore(sheet,{neck:false,stave:'scoretab',fingers:true,clickSeek:false,onBeatClick:i=>seek(i)});
  const play=button('▶ Tocar',{variant:'accent',attrs:{'data-stage-play':''},onClick:()=>active?pause():start()});
  const training=btn('Rutina · 20 min',()=>practice<0?beginRoutine():endRoutine());
  const barMenu=row(), audioControls=row();
  let flow,index=0,active=false,round=1,bpm,selection=-1,practice=-1,deadline,clock,original,version=0;
  let pausedAt=null,selectionEnd=-1;
  let sectionButtons=[], sources=new Set();
  const noteName=n=>names[cfg.root][n.degree-1];
  const label=n=>cfg.labels==='note'?noteName(n):cfg.labels==='finger'?n.finger:n.degree;
  const range=()=>{
    if(selection<0)return [0,flow.events.length-1];
    const start=flow.events.findIndex(n=>n.section===selection);
    return [start,start+flow.route.slice(selection,selectionEnd+1).reduce((sum,p)=>sum+p.notes.length,0)-1];
  };

  function show(i,time=null,duration=0) {
    const n=flow.events[i];
    if(!n)return;
    index=i;
    const part=flow.route[n.section];
    const next=flow.events[i+1];
    const origin=n.slide?n:n.linked?flow.events[i-1]:null;
    const target=n.slide?next:n.linked?n:null;
    const zones=flow.zones[n.material];
    const zone=zones.find(z=>z.id===n.shape && z.notes.some(x=>x.s===n.s&&x.f===n.f)) ??
      zones.filter(z=>z.id===n.shape).sort((a,b)=>Math.abs(a.from-n.f)-Math.abs(b.from-n.f))[0];
    const notes=cfg.mode==='horizontal'?part.notes:zone?.notes??[];
    const context=new Map();
    for(const x of notes){
      if(x.s===n.s && (x.f===n.f || x.f===target?.f)) continue;
      const degree=x.degree??degrees[x.interval];
      context.set(x.s+'-'+x.f,{s:x.s,f:x.f,fill:colors[degree],degree,alpha:.64,scale:.76,
        label:cfg.labels==='note'?names[cfg.root][degree-1]:cfg.labels==='degree'?degree:'',instant:true});
    }
    board.dots([...context.values()],'trail');
    board.clearArrows();
    board.dots(n.slide?[{...target,label:label(target),fill:'#fff',text:'#7229b1',stroke:'#9d53ef',dashed:true,instant:true}]:[],'arrows');
    if(n.slide) board.arrow(n,target,{color:'#a855f7',width:4,bend:0});
    const dot={...n,key:'playing',instant:true,fill:colors[n.degree],halo:'#fff',haloAlpha:.9,label:label(n)};
    board.dots([dot]);
    if(n.slide && time!=null){
      const token=version;
      engine.at(time+duration*.45,()=>{
        if(token!==version || index!==i)return;
        const el=board.svg.querySelector('[data-layer="notes"] .ab-dot');
        if(!el)return;
        const dest=board.geo.at(target.s,target.f);
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
          el.animate([{transform:el.style.transform},{transform:'translate('+dest.x+'px,'+dest.y+'px)'}],
            {duration:Math.max(1,(time+duration-engine.time)*1000),easing:'linear'});
      });
    }
    sectionButtons.forEach((b,k)=>b.setAttribute('aria-current',String(k===n.section)));
    const technique=n.passing?' · 6ª de paso':n.shift?' · cambio con púa':n.extended?' · extensión':'';
    heading.textContent=n.resolve?'Resolución · '+noteName(n):'Forma '+n.shape+' · '+materials[n.material]+technique;
    detail.textContent=origin?'Slide · '+(n.s+1)+'ª cuerda · '+origin.f+' → '+target.f+' · '+noteName(origin)+' → '+noteName(target)+' · dedo '+origin.finger
      :(n.s+1)+'ª cuerda · traste '+n.f+' · '+noteName(n)+' · dedo '+n.finger;
    pulse.textContent=bpm+' BPM · vuelta '+round+' · compás '+(1+Math.floor(n.beat/4));
    score.seekBeat(i);
  }

  function pause() {
    if(active && practice>=0)pausedAt=performance.now();
    version++;
    active=false;
    transport.stop();
    for(const s of sources) s.stop();
    sources.clear();
    play.textContent='▶ Tocar';
  }
  function sound(i,t,d,single=false) {
    const n=flow.events[i];
    if(!single && (n.linked || (cfg.mode==='improv'&&!n.slide&&!n.resolve)))return;
    const source=engine.pluck(n.midi,t,{dur:n.slide?d*1.95:Math.min(d*.96,1.8),vel:.8});
    sources.add(source);
    source.onended=()=>sources.delete(source);
    if(n.slide){
      const distance=flow.events[i+1].f-n.f;
      source.playbackRate.setValueAtTime(1,t+d*.45);
      source.playbackRate.exponentialRampToValueAtTime(2**(distance/12),t+d);
    }
  }
  async function seek(i) {
    if(!flow.events[i])return;
    pause();
    if(selection>=0 && (i<range()[0]||i>range()[1])) choose(-1);
    show(i);
    const token=version;
    await engine.ensure();
    if(token===version)sound(i,engine.time+.02,30/bpm,true);
  }
  async function start() {
    pause();
    if(practice>=0 && pausedAt!=null)deadline+=performance.now()-pausedAt;
    pausedAt=null;
    const token=version;
    active=true;
    play.textContent='Ⅱ Pausa';
    const [lo,hi]=range();
    let cursor=index>=hi||index<lo?lo:index;
    if(flow.events[cursor].linked)cursor--;
    let duration,remaining=cfg.count?4:0,tail=0,finished=false;
    await engine.ensure();
    if(token!==version)return;
    await transport.start({
      stepSeconds:()=>duration,
      tick(_,t){
        if(finished)return false;
        if(remaining){
          const beat=remaining--;
          duration=60/bpm;
          engine.click(t,{accent:beat===4,sound:'wood'});
          engine.at(t,()=>{pulse.textContent='Entrada · '+beat;});
          return;
        }
        if(tail>0){
          tail--;
          duration=60/bpm;
          if(cfg.click)engine.click(t,{vol:.45});
          return;
        }
        if(cursor>hi){
          if(!cfg.loop && practice<0){
            finished=true;
            duration=1;
            engine.at(t,()=>{active=false;index=lo;play.textContent='▶ Tocar';});
            return;
          }
          cursor=lo;
          if(round%cfg.rounds===0)bpm=Math.min(180,bpm+cfg.rise);
          round++;
        }
        const i=cursor++, n=flow.events[i], d=240/(bpm*n.dur);
        duration=Math.min(60/bpm,d);
        tail=Math.max(0,4/n.dur-1);
        if(cfg.click && Number.isInteger(n.beat))engine.click(t,{accent:n.beat%4===0,vol:.45});
        if(cfg.mode==='improv' && i%8===0)engine.pad([48,52,55].map(m=>m+cfg.root),t,8*d,.25);
        sound(i,t,d);
        engine.at(t,()=>{if(token===version)show(i,t,d);});
      },
    });
  }
  function choose(k,end=k) {
    pause();
    selection=k;
    selectionEnd=end;
    index=range()[0];
    round=1;bpm=cfg.bpm;
    show(index);
    barMenu.replaceChildren(h('span',{class:'hint'},k<0?'Recorrido completo':end===k?'Tramo '+(k+1)+' seleccionado':'Tramos '+(k+1)+'–'+(end+1)));
    if(k>=0)barMenu.append(btn('Volver al recorrido completo',()=>choose(-1)));
  }
  function change(key,value) {
    if(practice>=0)endRoutine();
    cfg[key]=value;
    if(key==='strings')cfg.group='all';
    storage.set(id,cfg);
    render(['bpm','click','count','loop','labels','rise','rounds','pure'].includes(key));
  }
  function menu(k,name,list) {
    return field(name,select(list,cfg[k],v=>change(k,typeof defaults[k]==='number'?Number(v):v)));
  }
  function render(keepSelection=false) {
    pause();
    flow=buildFlow(cfg);
    const {events,route:parts}=flow;
    controls.replaceChildren(menu('mode','Recorrido',options(modes)),menu('root','Tonalidad',keys.map((k,value)=>({label:names[value][0]+' mayor',value}))),
      menu('material',cfg.mode==='layers'?'Frase de enlace':'Material',options(materials)));
    if(cfg.mode==='horizontal')controls.append(
      menu('strings','Agrupación',[1,2,3].map(value=>({value,label:value===1?'Una cuerda':value+' cuerdas'}))),
      menu('group','Cuerdas',[{value:'all',label:cfg.strings===1?'Todas · 1ª a 6ª':'Todos los grupos contiguos'},
        ...stringGroups(cfg.strings).map(set=>({value:set.join('-'),label:groupLabel(set)}))]));
    if(cfg.mode==='vertical')controls.append(menu('shape','Forma',['all',...'CAGED'].map(value=>({value,label:value==='all'?'Todas':value}))));
    controls.append(toggle('Descendente',cfg.down,v=>change('down',v)));
    help.textContent=guide[cfg.mode];
    if(events.some(n=>n.passing||n.shift)){
      controls.append(toggle('Tríada pura',cfg.pure,v=>change('pure',v)));
      help.textContent+=cfg.pure?' En los saltos de quinta a tónica toca ambas notas con púa, sin deslizar.':
        ' Entre quinta y tónica, usa la sexta de paso. Desliza dos trastes entre quinta y sexta. Activa «Tríada pura» para omitir la nota de paso.';
    }
    if(parts.some(p=>p.notes.some(n=>n.extended)))help.textContent+=' * Extensión de tríada cuando ambas formas comparten un único traste.';
    const tempo=h('input',{type:'number',min:30,max:180,value:cfg.bpm,style:'width:86px'});
    tempo.onchange=()=>change('bpm',Math.min(180,Math.max(30,Math.round(Number(tempo.value)||60))));
    audioControls.replaceChildren(field('BPM',tempo),toggle('Metrónomo',cfg.click,v=>change('click',v)),
      toggle('Cuenta previa',cfg.count,v=>change('count',v)),toggle('Bucle',cfg.loop,v=>change('loop',v)),
      menu('labels','Mástil',options({degree:'Grados',note:'Notas',finger:'Dedos'})));
    if(cfg.loop)audioControls.append(menu('rise','Subir BPM',[0,2,5,10]),menu('rounds','Cada X vueltas',[1,2,3,4,5]));
    sectionButtons=parts.map((p,i)=>{
      const slide=p.notes.find(n=>n.slide||n.shift);
      const text=cfg.mode==='horizontal'?p.a+' → '+p.b:cfg.mode==='links'?(slide.s+1)+'ª':p.a===p.b?p.a+' · '+materials[p.material]:p.a+' → '+p.b+' · '+(slide.s+1)+'ª';
      return btn(text+(p.notes.some(n=>n.extended)?' *':''),()=>choose(i));
    });
    route.classList.toggle('flow-matrix',!!parts[0].block);
    if(parts[0].block){
      const width=cfg.mode==='links'?6:5;
      route.replaceChildren();
      for(let i=0;i<parts.length;i+=width){
        const p=parts[i];
        const label=cfg.mode==='links'?p.a+' → '+p.b:groupLabel(p.block.split('-'));
        const line=row(btn(label,()=>choose(i,i+width-1)),...sectionButtons.slice(i,i+width));
        line.style.setProperty('--steps',width);
        route.append(line);
      }
    }else route.replaceChildren(...sectionButtons);
    legend.replaceChildren(...[1,3,5,2,6,4,7].map(d=>h('span',{class:'flow-degree',style:'--degree:'+colors[d]},d+' · '+names[cfg.root][d-1])));
    score.load(flowTex(events,cfg.bpm,title+' · '+names[cfg.root][0]+' mayor · '+modes[cfg.mode],cfg.root));
    if(keepSelection && selection>=0)choose(selection,selectionEnd);
    else choose(-1);
  }
  function beginRoutine(){
    pause();
    original={...cfg};practice=0;
    advance();
    clock=setInterval(()=>{
      if(pausedAt!=null)return;
      if(performance.now()>=deadline){practice++;advance();}
      if(practice<0)return;
      const secs=Math.ceil((deadline-performance.now())/1000);
      if(cfg.mode==='horizontal'){
        const group=String(Math.min(5,6-Math.ceil(secs/30)));
        if(cfg.group!==group){cfg.group=group;render();start();}
      }
      const current=cfg.mode==='horizontal'?'Cuerda '+(Number(cfg.group)+1):modes[cfg.mode];
      lesson.textContent='Bloque '+(practice+1)+'/5 · '+current+' · '+Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
    },500);
  }
  function advance(){
    if(practice>=routine.length){endRoutine();lesson.textContent='Rutina terminada · 20 min';return;}
    const [minutes,mode,material]=routine[practice];
    Object.assign(cfg,{mode,material,shape:'all',strings:1,group:'0',loop:true});
    deadline=performance.now()+minutes*60000;
    training.textContent='Terminar rutina';
    render();start();
  }
  function endRoutine(){
    clearInterval(clock);practice=-1;
    Object.assign(cfg,original);
    training.textContent='Rutina · 20 min';
    lesson.textContent='';
    render();
  }
  route.classList.add('flow-route');
  const dock=h('div',{class:'row','data-stage-dock':'controls'},play,
    btn('↤ Inicio',()=>choose(selection,selectionEnd)),btn('◀ Nota',()=>seek(Math.max(range()[0],index-1))),
    btn('Nota ▶',()=>seek(Math.min(range()[1],index+1))),pulse,heading,detail);
  root.append(header('Aprender el mástil',title,summary),panel(controls,help,audioControls,row(training,lesson)),
    panel(route,barMenu,board.el,dock,legend),panel(scoreToolbar(score,{playback:false,layout:true}),sheet));
  ctx.onCleanup(()=>{clearInterval(clock);pause();score.destroy();});
  render();
}

export default {id,title,summary,group:'neck',icon:'↗',isNew:true,mount};
