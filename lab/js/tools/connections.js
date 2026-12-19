import { buildRun, lessons, materials, mazeMove, pairs, positions } from '../core/connections.js';
import { cell, intervals, tuning } from '../core/academy.js';
import { pcName } from '../core/music.js';
import { JOURNAL, recordAttempt } from '../core/learning.js';
import { eventsToBeats, beatsToAlphaTex } from '../core/alphatex.js';
import { assessRun } from '../core/runAssessment.js';
import { practiceMic } from '../audio/academyMic.js';
import { createAnimBoard, createPlayer, noteName } from '../ui/animboard.js';
import { createScore, scoreToolbar } from '../ui/score.js';
import { button, field, h, select } from '../ui/dom.js';
import { header } from './common.js';

const row=(...children)=>h('div',{class:'row'},...children);
const panel=(...children)=>h('section',{class:'panel stack'},...children);
const hint=text=>h('p',{class:'hint'},text);
const btn=(label,onClick,accent=false)=>button(label,{onClick,variant:accent?'accent':'outline'});
const options=obj=>Object.entries(obj).map(([value,label])=>({value,label}));
const range=n=>Array.from({length:n},(_,i)=>i);
const degree=n=>n.interval===6?(n.sharpFour?'♯4':'♭5'):intervals[n.interval];
const location=n=> (n.s+1)+'ª · traste '+n.f;
const colors=['#2166c2','#138065','#bf5914'];
const defaults={root:9,scale:'pentatonicMinor',pair:'ED',reverse:0,length:2,lesson:'bridge',string:5,
  seed:0,order:'up',art:'pick',degree:3,bars:2,bpm:70,view:'both',labels:'degree',round:1,layer:'all'};
const modes={both:'Ambas',a:'Salida',b:'Llegada',shared:'Compartidas',memory:'De memoria',fade:'9 rondas',ear:'De oído'};
const stringLessons=['strings','bridge','shift','return'];

function mount(root,ctx) {
  const {storage,engine}=ctx;
  const cfg={...defaults};
  const params={...storage.get('connections',{}),...ctx.params};
  for(const [k,v] of Object.entries(defaults)) {
    if(params[k]!=null) cfg[k]=typeof v==='number'?Number(params[k]):params[k];
  }
  const board=createAnimBoard({tuning,from:0,to:24,title:'Conectando los patrones'});
  board.el.classList.add('is-clickable');
  const mic=practiceMic(ctx);
  const controls=h('div',{class:'connection-controls'}), aids=row(), transport=row(), actions=row();
  const map=row(), title=h('h2',{'data-stage-hud':'chord'}), instruction=hint('');
  const status=h('strong',{'data-stage-hud':'caption','aria-live':'polite'}), result=hint('');
  const progress=h('details'), tab=h('div');
  const score=createScore(tab,{neck:false,stave:'scoretab',clickSeek:false,onBeatClick:i=>step(i)});
  const sheet=panel(scoreToolbar(score,{playback:false,stave:true}),tab);
  // La capa de contexto permanece visible en WebGL. Evita superponer dos
  // esferas en el mismo punto cuando llega la nota del reproductor.
  let context=[],foreground=[];
  function drawNotes(notes) {
    foreground=notes;
    const occupied=new Set(notes.map(cell));
    board.dots(context.filter(n=>!occupied.has(cell(n))),'trail');
    board.dots(notes);
  }
  const player=createPlayer({...board,dots:drawNotes},engine,{onStep:showStep,onEnd:ended});
  const play=button('▶ Demostración',{variant:'accent',attrs:{'data-stage-play':''},onClick:()=>active?stop():demo()});
  let run,edgeIndex,current,active=false,testing=false,errors,started,timer,answers,help,limit,version=0;
  let mode,hidden,improv,replayNode;
  const edge=()=>run.edges[edgeIndex];
  const label=n=>cfg.labels==='note'?noteName(n.midi):cfg.labels==='degree'?degree(n):'';
  const ask=(k,name,list)=>field(name,select(list,cfg[k],v=>change({[k]:typeof defaults[k]==='number'?+v:v})));
  const pairName=p=>(cfg.reverse?[p[1],p[0]]:[...p]).join(' → ');
  const material=()=>materials.find(x=>x.id===cfg.scale).label;
  const challenge=()=>pcName(cfg.root)+' · '+material()+' · '+run.zones.map(z=>z.id).join(' → ');

  function change(patch) {
    if(patch.lesson) {
      if(cfg.lesson==='exam'||cfg.lesson==='rebuild') patch.view='both';
      if(cfg.lesson==='shift' && !patch.art) patch.art='pick';
      if(patch.lesson==='return' && cfg.order==='random') patch.order='up';
      if(patch.lesson==='shift') patch.art='slide';
      if(patch.lesson==='exam') patch.view='memory';
      if(patch.lesson==='rebuild') patch.view='a';
      if(patch.lesson==='diagonal') patch.seed=cfg.seed+1;
    }
    Object.assign(cfg,patch);
    if(!patch.round) cfg.round=1;
    render();
  }

  function configure() {
    const choices={root:range(12),scale:materials.map(x=>x.id),pair:pairs,lesson:Object.keys(lessons),
      string:range(6),reverse:[0,1],length:[2,3,4,5],bars:[0,1,2,4],view:Object.keys(modes),
      layer:['all','roots','fifths','triads','sevenths'],
      labels:['degree','note','none'],art:['pick','slide','legato'],order:['up','down','random'],
      bpm:range(31).map(i=>40+i*5),round:range(9).map(i=>i+1)};
    for(const [key,allowed] of Object.entries(choices)) if(!allowed.includes(cfg[key])) cfg[key]=defaults[key];
    if(!Number.isSafeInteger(cfg.seed)||cfg.seed<0) cfg.seed=0;
    const lengths=choices.length.filter(length=> (cfg.lesson!=='maze'||length===2) &&
      positions(cfg.root,cfg.scale,cfg.pair,length,cfg.reverse).every(z=>z.to<=24));
    if(!lengths.includes(cfg.length)) cfg.length=lengths.at(-1);
    run=buildRun(cfg);
    const degrees=[...new Set(run.zones[1].notes.map(n=>n.interval))].filter(Boolean).sort((a,b)=>a-b);
    if(!degrees.includes(cfg.degree)) {cfg.degree=degrees[0];run=buildRun(cfg);}
    mode=cfg.view==='fade'?['both','shared','memory'][Math.floor((cfg.round-1)/3)]:cfg.view;
    hidden=['memory','ear'].includes(mode);
    improv=cfg.lesson==='improv';
    controls.replaceChildren(
      ask('root','Tónica',choices.root.map(value=>({value,label:pcName(value)}))),
      ask('scale','Material',materials.map(x=>({value:x.id,label:x.label}))),
      ask('lesson','Ejercicio',Object.entries(lessons).map(([value,[label]],i)=>({value,label:(i+1)+' · '+label}))),
      ask('pair','Primer enlace',pairs.map(value=>({value,label:pairName(value)}))),
      ask('reverse','Sentido',options({0:'Hacia el puente',1:'Hacia la cejuela'})),
      ask('length','Formas',lengths));
    if(stringLessons.includes(cfg.lesson)) controls.append(ask('string','Cuerda de cruce',range(6).map(value=>({value,label:(value+1)+'ª'}))));
    if(['common','rebuild'].includes(cfg.lesson)) controls.append(ask('order','Orden',options({up:'Ascendente',down:'Descendente',random:'Aleatorio'})));
    if(cfg.lesson==='interval') controls.append(ask('degree','Desde la tónica',degrees.map(value=>({value,label:degree(run.zones[1].notes.find(n=>n.interval===value))}))));
    if(cfg.lesson==='return') controls.append(ask('order','Recorrido',options({up:'Sube y baja',down:'Baja y sube'})));
    if(improv) controls.append(ask('bars','Compases por forma',options({1:'1',2:'2',4:'4',0:'Sorpresa'})));
    else if(cfg.lesson==='diagonal') controls.append(field('Grupos',select(options({0:'2 + 3',1:'3 + 2'}),cfg.seed%2,v=>change({seed:+v}))));
    if(!improv) controls.append(ask('art','Técnica',options({pick:'Púa alterna',legato:'Ligados',slide:'Slide'})));
    controls.append(ask('bpm','Pulsos por minuto',choices.bpm));
    aids.replaceChildren(ask('view','Ayuda',options(modes)),ask('labels','Etiquetas',options({degree:'Grados',note:'Notas',none:'Sin texto'})),
      ask('layer','Resaltar en el mapa',options({all:'Todo',roots:'Tónicas',fifths:'Tónica y quinta',triads:'Tríada',sevenths:'Con séptima'})));
    if(cfg.view==='fade') aids.append(h('strong',{},'Ronda '+cfg.round+'/9 · '+modes[mode]));
    storage.set('connections',{...cfg});
    ctx.setParams({...cfg});
  }

  function paint(index) {
    edgeIndex=index;
    const e=edge();
    title.textContent=pcName(cfg.root)+' · '+e.a.id+' → '+e.b.id+' · '+e.shared.length+' compartidas';
    map.replaceChildren(...run.zones.map((z,i)=>btn(hidden?z.id:z.id+' · '+z.from+'–'+z.to,()=>{
      const k=run.events.findIndex(n=>n.edge===Math.min(i,run.edges.length-1));
      if(k>=0) step(k);
    },i===index||i===index+1)));
    const dots=[];
    const tones=new Set(e.all.map(n=>n.interval));
    const fifth=tones.has(7)?7:6;
    const triad=[0,tones.has(4)?4:3,fifth];
    const layers={roots:[0],fifths:[0,fifth],triads:triad,sevenths:[...triad,10,11]};
    if(!hidden) [e.origin,e.shared,e.target].forEach((group,i)=>{
      if((mode==='a'&&i===2)||(mode==='b'&&i===0)||(mode==='shared'&&i!==1)) return;
      for(const n of group) if(cfg.layer==='all'||layers[cfg.layer].includes(n.interval))
        dots.push({...n,label:label(n),fill:colors[i],stroke:n.interval?'#fff':'#eb354c',strokeWidth:n.interval?1:3});
    });
    context=dots;
    board.dots(context,'trail');
  }

  function stop() {
    version++;
    clearInterval(timer);
    player.stop();
    mic.stop();
    replayNode?.stop();
    replayNode=null;
    testing=active=false;
    play.textContent=improv?'▶ Improvisar':'▶ Demostración';
  }
  function showStep(i) {
    const n=run.events[i];
    if(!n||testing) return;
    current=i;
    if(n.edge!==edgeIndex) {paint(n.edge);drawNotes(foreground);}
    if(!sheet.hidden) score.seekBeat(i);
    const chord=n.chordRoot?' · '+noteName(n.chordRoot)+(n.minor?'m':''):'';
    status.textContent=(i+1)+' / '+run.events.length+chord+' · '+(improv?
      'Forma '+n.zone+' · resuelve en '+noteName(n.midi):hidden?'Escucha y recuerda':
      location(n)+' · '+noteName(n.midi)+' ('+degree(n)+') · '+(n.art??(n.pick==='D'?'↓':'↑')));
  }
  function step(i) {
    if(!run.events.length) return;
    if(testing) render();
    stop();
    const index=Math.max(0,Math.min(run.events.length-1,i));
    if(run.events[index].art==='S') engine.ensure().then(()=>slide(index,engine.time+.02,60/cfg.bpm));
    player.show(index,{sound:true});
  }
  function slide(i,t,spb) {
    const n=run.events[i];
    if(!improv&&n?.art==='S') engine.pluck(n.midi,t,{dur:spb,legato:true,bend:[run.events[i-1].f-n.f,0],bendSpan:.3});
  }
  function demo(loop=false,echo=false) {
    if(testing) render();
    if(improv && !cfg.bars) change({seed:Math.floor(Math.random()*1000)});
    stop();
    active=true;
    play.textContent='■ Parar';
    const pivot=run.events.findIndex((n,i)=>i && n.edge===edgeIndex && n.zone===edge().b.id);
    const center=pivot<0?Math.max(0,current):pivot;
    player.play({tempo:cfg.bpm,countIn:echo||improv?4:0,from:loop?Math.max(0,center-1):0,
      to:loop?center+1:null,repeat:loop});
    active=echo?'echo':true;
  }
  function ended() {
    if(!active) return;
    const echo=active==='echo';
    stop();
    if(echo) begin();
    else if(cfg.lesson==='infinite') {change({seed:cfg.seed+1});demo();}
    else if(improv) status.textContent='¿Cambiaste a tiempo y resolviste la respuesta en la nota propuesta?';
  }

  function sound(n) {
    engine.ensure().then(()=>engine.pluck(n.midi,engine.time+.02,{dur:.65,vel:.8}));
  }
  function prompt() {
    const n=run.events[answers.length];
    if(n.edge!==edgeIndex) paint(n.edge);
    const goal=run.events.at(-1);
    const countdown=limit?' · '+Math.max(0,Math.ceil((limit-performance.now())/1000))+' s':'';
    if(cfg.lesson==='maze') {
      status.textContent='Salida '+location(run.events[0])+' → '+location(goal)+' · '+answers.length+' pasos'+countdown;
      return;
    }
    const cue=mode==='ear'?'Busca el sonido en la '+(n.s+1)+'ª':
      cfg.lesson==='exam'?'De '+location(run.events[0])+' a '+location(goal)+' · '+(n.s+1)+'ª':
      (n.s+1)+'ª · '+degree(n)+' ('+noteName(n.midi)+')';
    status.textContent='Paso '+(answers.length+1)+' / '+run.events.length+' · '+cue+countdown;
  }
  function begin(timed=false) {
    stop();
    testing=true;
    started=performance.now();
    errors=0;
    answers=[];
    help=!hidden;
    sheet.hidden=true;
    player.load([]);
    paint(0);
    limit=timed||cfg.lesson==='exam'?started+Math.max(6,run.events.length*120/cfg.bpm)*1000:0;
    if(limit) timer=setInterval(()=>{
      if(performance.now()>=limit) finish(0,'Mástil','Se acabó el tiempo.');
      else prompt();
    },250);
    result.textContent='Pulsa el mástil para responder.';
    prompt();
    if(mode==='ear') sound(run.events[0]);
  }
  board.onClick(hit=>{
    if(active) return;
    const n=edge().all.find(x=>cell(x)===cell(hit));
    if(!testing) {
      if(n){sound(n);status.textContent=location(n)+' · '+noteName(n.midi)+' · '+degree(n);}
      return;
    }
    const maze=cfg.lesson==='maze', goal=run.events.at(-1);
    const ok=n && (maze && answers.length?mazeMove(edge(),answers,n,goal,cfg.reverse):
      cell(n)===cell(run.events[answers.length]));
    if(!ok) {
      errors++;
      result.textContent=maze?'Revisa el sentido y pasa por un punto común.':'Revisa la cuerda y el grado. Inténtalo otra vez.';
      return;
    }
    if(mode!=='ear') sound(n);
    answers.push(n);
    result.textContent='Bien · '+noteName(n.midi)+' · '+location(n);
    drawNotes((maze?answers:[n]).map(x=>({...x,fill:'#138065',label:label(x)})));
    if(maze?cell(n)===cell(goal):answers.length===run.events.length) {
      finish(Math.round(100*answers.length/(answers.length+errors)),'Mástil',answers.length+' aciertos · '+errors+' errores');
    } else {
      prompt();
      if(mode==='ear'&&!maze) sound(run.events[answers.length]);
    }
  });

  function finish(scoreValue,source,message) {
    const seconds=Math.round((performance.now()-started)/1000);
    // Las rondas guiadas y sin mapa comparten repaso. Al volver, pide recuerdo activo.
    const review={...cfg,view:mode==='ear'?'ear':'memory',round:1,layer:'all',labels:'degree'};
    const saved=recordAttempt(storage,{source,score:scoreValue,aided:help,seconds,
      route:['connections',review],title:lessons[cfg.lesson][0]+' · '+challenge()});
    const replay=source==='Micrófono'?mic.recording():null;
    const aided=help;
    const next=cfg.view==='fade'&&cfg.round<9;
    if(next) cfg.round++;
    render();
    status.textContent=scoreValue+'/100 · '+source+(aided?' · con ayuda':' · sin diagrama');
    result.textContent=message+' · Repaso '+saved.due;
    if(replay) actions.append(btn('Oír mi toma',()=>{
      stop();
      const audio=engine.ctx;
      const buffer=audio.createBuffer(1,replay.samples.length,replay.sampleRate);
      buffer.copyToChannel(replay.samples,0);
      const node=audio.createBufferSource();
      replayNode=node;
      node.buffer=buffer;
      node.connect(audio.destination);
      node.start();
    }));
  }

  async function listen() {
    if(testing) render();
    stop();
    current=-1;
    const id=version, stepTime=60/cfg.bpm;
    help=!hidden;
    started=performance.now();
    active=true;
    play.textContent='■ Cancelar toma';
    status.textContent='Preparando el micrófono…';
    try {
      const track=await mic.capture(stepTime*run.events.length+.2,t=>{
        if(t<0) status.textContent='Entra en '+Math.ceil(-t/stepTime);
        else {
          const i=Math.floor(t/stepTime);
          if(i!==current && i<run.events.length) player.show(i);
        }
      },4*stepTime);
      if(!track||id!==version) return;
      const assessment=assessRun(mic.recording(),run.events,tuning,stepTime);
      if(assessment.valid) finish(assessment.score,'Micrófono',assessment.message);
      else {stop();status.textContent=assessment.message;}
    } catch(e) {if(id===version){stop();status.textContent=e.message;}}
  }

  function history() {
    const rows=Object.values(storage.get(JOURNAL,{})).filter(r=>{
      const [tool,p]=r.route;
      return tool==='connections' && +p.root===cfg.root && p.scale===cfg.scale && +p.length===2;
    });
    const grid=h('div',{class:'connection-map'});
    const columns=['Ida','Vuelta','Slide','Impro'];
    grid.append(h('b',{},'Par'),...columns.map(x=>h('b',{},x)));
    const weak=[];
    const stats=list=>list.length?list.reduce((v,r)=>v+r.hits,0)+'/'+list.reduce((v,r)=>v+r.count,0):'·';
    for(const pair of pairs) {
      grid.append(h('b',{},[...pair].join('–')));
      const group=rows.filter(r=>r.route[1].pair===pair);
      columns.forEach((name,i)=>{
        const list=group.filter(({route:[,p]})=>i<2?+p.reverse===i:i===2?p.art==='slide'&&p.lesson!=='improv':p.lesson==='improv');
        const patch={pair,length:2,reverse:i===1?1:0,lesson:i===3?'improv':i===2?'shift':'bridge',art:i===2?'slide':'pick'};
        const value=stats(list);
        const b=btn(value,()=>change(patch));
        b.setAttribute('aria-label',pair+' · '+name+' · '+value);
        grid.append(b);
        if(i<2) weak.push({patch,hits:list.reduce((n,r)=>n+r.hits,0)});
      });
    }
    const strings=row(...range(6).map(string=>btn((string+1)+'ª · '+stats(rows.filter(({route:[,p]})=>
      p.pair===cfg.pair && +p.reverse===cfg.reverse && +p.string===string && stringLessons.includes(p.lesson))),
      ()=>change({string,length:2,lesson:'bridge'}))));
    progress.replaceChildren(h('summary',{},'Progreso · '+pcName(cfg.root)+' · '+material()),
      hint('Enlaces de dos formas. Aprobados sin diagrama / intentos, incluidas las autoevaluaciones. Pulsa una casilla para practicar.'),
      grid,h('h3',{},pairName(cfg.pair)+' · por cuerda'),strings,
      btn('Practicar el enlace menos superado',()=>change(weak.sort((a,b)=>a.hits-b.hits)[0].patch)));
  }

  function loadPlayer() {
    const beats=eventsToBeats(run.events);
    run.events.forEach((n,i)=>{if(n.art==='S') beats[i-1].notes[0].tech.push('/');});
    if(!sheet.hidden) score.load(beatsToAlphaTex(beats,{title:lessons[cfg.lesson][0],subtitle:challenge(),
      tempo:cfg.bpm,duration:4,showFingers:true}));
    player.load(run.events.map(n=>({notes:[n],d:1,silent:improv||n.art==='S',pad:n.pad,padBeats:4})),{
      backing:(_step,t,spb,_beat,i)=>slide(i,t,spb),
      trail:3,next:!hidden&&!improv,hand:!hidden&&!improv,fingers:!hidden&&!improv,arrows:!hidden&&!improv,
      labels:label,colorOf:()=>'#243248',mask:hidden?run.events.map(()=>false):null,click:true,
    });
  }

  function render() {
    stop();
    configure();
    current=-1;
    started=performance.now();
    help=!hidden;
    sheet.hidden=hidden||improv||!run.events.length;
    instruction.textContent=(cfg.length>2 && ['bridge','shift'].includes(cfg.lesson)?
      'Avanza por la misma cuerda sin retroceder. Di el nombre de cada forma al cruzar el límite.':
      cfg.lesson==='return'&&cfg.order==='down'?
      'Baja desde la primera cuerda hasta la elegida. Cambia de forma y vuelve hacia las agudas.':
      lessons[cfg.lesson][1])+' '+(improv?'':'Una nota por pulso.');
    status.textContent=challenge();
    result.textContent='';
    player.load([]);
    transport.replaceChildren();
    actions.replaceChildren();
    history();
    if(!run.events.length) {
      paint(0);
      status.textContent='Este material no permite ese recorrido completo. Prueba otro enlace o cambia de escala.';
      actions.append(btn('Usar pentatónica menor',()=>change({scale:'pentatonicMinor'})));
      return;
    }
    loadPlayer();
    paint(0);
    play.textContent=improv?'▶ Improvisar':'▶ Demostración';
    transport.append(play);
    if(improv) {
      actions.append(btn('Lo conseguí',()=>finish(100,'Autoevaluación','Cambio a tiempo.')),
        btn('Necesito repetir',()=>finish(0,'Autoevaluación','Vuelve a intentarlo a menor velocidad.')));
    } else {
      transport.append(btn('‹ Anterior',()=>step(current-1)),btn('Paso ›',()=>step((current+1)%run.events.length)),
        btn('Bucle del cambio',()=>demo(true)),btn('Escucha y repite',()=>demo(false,true)));
      actions.append(btn('Responder en el mástil',()=>begin(),true),btn('Contrarreloj',()=>begin(true)),
        btn('Pista',()=>{
          if(!testing) begin();
          help=true;
          const n=run.events[cfg.lesson==='maze'?1:answers.length];
          drawNotes([{...n,fill:'#2166c2',label:degree(n)}]);
          result.textContent=location(n);
        }),btn('Evaluar con micrófono',listen));
    }
    if(mode==='ear'&&!improv&&cfg.lesson!=='maze') actions.append(btn('Repetir sonido',()=>sound(run.events[testing?answers.length:Math.max(current,0)])));
    actions.append(btn('Reiniciar',render),btn('Variar recorrido',()=>change({seed:cfg.seed+1,
      ...(stringLessons.includes(cfg.lesson)?{string:(cfg.string+5)%6}:{}),
      ...(['common','rebuild'].includes(cfg.lesson)?{order:'random'}:{}),
      ...(cfg.lesson==='interval'?{degree:run.zones[1].notes.filter(n=>n.interval&&n.interval!==cfg.degree)[0]?.interval??cfg.degree}:{})})));
    const sequence=Object.keys(lessons);
    const next=sequence[sequence.indexOf(cfg.lesson)+1];
    if(next) actions.append(btn('Siguiente · '+lessons[next][0],()=>change({lesson:next})));
  }

  root.append(header('Aprender el mástil','Conectando los patrones',
    'Aprende dónde se unen dos formas CAGED y encadena hasta cinco. Empieza por una cuerda, escucha el cambio y pruébalo de memoria.'),
    panel(controls,instruction),panel(title,map,board.el,
      row(...['Salida','Compartidas','Llegada'].map((name,i)=>h('strong',{style:'color:'+colors[i]},'● '+name)),hint('Aro rojo · tónica')),
      status,transport,aids,actions,result,
      hint('El micrófono comprueba alturas y estima el pulso. La cuerda y el dedo los compruebas tú. Usa auriculares.')),
    sheet,panel(progress));
  ctx.onCleanup(()=>{stop();score.destroy();});
  render();
}

export default {id:'connections',title:'Conectando los patrones',group:'neck',icon:'↔',isNew:true,
  summary:'Enlaza formas CAGED contiguas con notas comunes, desplazamientos, frases y pruebas de memoria.',mount};

