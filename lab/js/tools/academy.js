import { areas, challenge, cell, countPositions, intervals, lessons, modes, scales, tuning } from '../core/academy.js';
import { JOURNAL, recordAttempt, reviewQueue, dailyPlan } from '../core/learning.js';
import { dateKey } from '../core/practice.js';
import { gestures } from '../core/expression.js';
import { QUALITY_LABEL, setName } from '../core/triadex.js';
import { solfege, mod, freqToMidi } from '../core/music.js';
import { PATTERNS } from '../core/exercises.js';
import { DRILL_LIST, drillVariants } from '../core/drills.js';
import { practiceMic } from '../audio/academyMic.js';
import { h, button, field, select } from '../ui/dom.js';
import { header } from './common.js';

const list = (n, start=0) => Array.from({length:n},(_,i)=>i+start);
const options = obj => Object.entries(obj).map(([value,label])=>({value,label}));
const panel = (...kids) => h('section',{class:'panel stack'},...kids);
const hint = text => h('p',{class:'hint'},text);
const row = (...kids) => h('div',{class:'row'},...kids);
const btn = (label,onClick,active=false) => button(label,{variant:active?'accent':'outline',onClick});
const links = {
  neck:[['Mapa del mástil','neckmap'],['A ciegas','blind'],['Intervalos','theorymotion']],
  harmony:[['Plan de 28 sesiones','triadmotion'],['Las doce formas','triadmotion',{ex:'twelve'}],['Conducción de voces','triadmotion',{ex:'hand'}],['CAGED en capas','cagedlayers']],
  scales:[['Laberinto','neckgames',{game:'maze'}],['Secuencias con tab','exercises'],['CAGED','cagedlayers']],
  play:[['Improvisar','jam'],['Dictado','triadmotion',{ex:'dictation'}],['Tu canción','triadmotion',{ex:'song'}],['Toca lo que oyes','earplay']],
  technique:[['Economy · Rick Graham','economy'],['Arpegios · Jack Gardiner','arpeggio-techniques'],['Revisar mi toma','recorder'],['Timing','timing']],
  expression:[['Vibrato con clic','vibrato'],['Rock melódico','melodic-rock'],['Grabar y comparar','recorder']],
};

function mount(root,ctx) {
  const { storage, engine }=ctx;
  const mic=practiceMic(ctx);
  const c={area:'neck',topic:'roots',root:9,scale:'pentatonicMinor',set:0,inv:0,quality:'maj',pos:0,string:0,degree:4,from:5,pattern:'straight',direction:'up',seed:0,ear:ctx.params.ear};
  const page=h('div',{class:'stack'});
  const journal=h('div',{class:'stack'});
  const nav=row();
  let hideTimer, playing, disposed=false, epoch=0;
  let bpm=70;
  function cancel(){
    epoch++;
    clearTimeout(hideTimer);
    clearInterval(playing);
    mic.stop();
  }
  ctx.onCleanup(()=>{disposed=true;cancel();});
  const go=(id,p={})=>ctx.go(id,p);
  function open([id,p]){
    if(id==='academy') { Object.assign(c,p); render(); }
    else go(id,p);
  }

  function matrix(all){
    const harmony=c.area==='harmony';
    const play=harmony?'inversion':'box';
    const n=harmony?12:countPositions(c.scale);
    const label=harmony?'Tríada '+QUALITY_LABEL[c.quality]:scales.find(q=>q.id===c.scale)?.label;
    const grid=h('div',{style:'display:grid;grid-template-columns:58px repeat('+n+',minmax(54px,1fr));align-items:center;text-align:center;gap:4px'});
    const box=h('details',{},h('summary',{},'Mapa de progreso · '+label),hint(harmony?'Grupos de cuerdas · F, 1ª y 2ª inversión. Elige una casilla para practicar.':'Cada columna corresponde a una posición. Elige una casilla para reconstruirla.'));
    function show(source) {
      const byKey=new Map();
      for (const r of all) {
        const p=r.route[1];
        if(p.topic!==play || r.source!==source || (harmony?p.quality!==c.quality:p.scale!==c.scale))continue;
        byKey.set(p.root+'/'+(harmony?p.set*3+p.inv:p.pos),r);
      }
      grid.replaceChildren(h('small',{},'Tono'),...list(n).map(i=>h('small',{},harmony?setName(Math.floor(i/3))+' '+['F','1ª','2ª'][i%3]:'P'+(i+1))));
      for(const root of list(12)) {
        grid.append(h('strong',{},solfege(root)));
        for(const i of list(n)){
          const r=byKey.get(root+'/'+i);
          const color=!r?'var(--line)':r.stage>=3?'#1a795b':r.stage?'#ac6816':'#b54040';
          grid.append(h('button',{type:'button',style:'padding:7px 2px;background:'+color+';color:'+(r?'white':'var(--ink)')+';border:0;border-radius:6px;cursor:pointer',
            title:r?r.title+' · repaso '+r.due:'Sin evaluar',
            onClick:()=>open(['academy',{area:c.area,topic:play,root,...(harmony?{set:Math.floor(i/3),inv:i%3}:{pos:i})}])},
            r?Math.round(100*r.hits/r.count)+'%':'–'));
        }
      }
    }
    show('Mástil');
    box.append(field('Evidencia',select(['Mástil','Micrófono'],'Mástil',show)),
      h('div',{style:'max-width:100%;overflow:auto'},grid),hint('Porcentaje de intentos superados sin pistas. Verde desde tres repasos espaciados. Rojo indica que toca volver a estudiar.'));
    return box;
  }
  function progress(){
    const history=storage.get(JOURNAL,{});
    const due=reviewQueue(history);
    const all=Object.values(history).sort((a,b)=>b.date.localeCompare(a.date));
    const details=h('details',{},h('summary',{},'Historial · '+all.length+' objetivos'));
    const levels=['Aprendiendo','Recordando','En repaso','Consolidando','Retenido','Retenido','Mantenimiento'];
    for(const r of all) details.append(row(btn(r.title,()=>open(r.route)),
      hint(r.source+' · '+r.score+'/100'+(r.aided?' con ayuda':'')+' · '+levels[r.stage]+' · '+r.hits+'/'+r.count+' superados · '+r.due)));
    const today=all.filter(r=>r.date===dateKey()).length;
    const daily = Object.keys(areas).filter(a=>!all.some(r=>r.date===dateKey() && (r.route[1].area===a || (a==='technique'&&r.route[0]==='drills') || (a==='expression'&&r.route[0]==='bendlab'))));
    const action=due.length?btn('Repasar · '+due[0].title,()=>open(due[0].route),true):
      daily.length?btn('Entrenar hoy · '+areas[daily[0]],()=>switchArea(daily[0]),true):hint('Has practicado las seis áreas.');
    const duration=select([12,18,25,30,45],30);
    journal.replaceChildren(panel(row(h('strong',{},today+' objetivos hoy · '+due.length+' pendientes'),action),
      row(field('Minutos',duration),btn('Preparar sesión de seis bloques',()=>ctx.editSession(dailyPlan(history,+duration.value),'Academia de hoy'))),
      ['scales','harmony'].includes(c.area)?matrix(all):null,details));
  }
  function switchArea(area){
    c.area=area;
    c.topic=Object.keys(lessons[area]??{})[0]??'';
    render();
  }
  function earPractice() {
    const box=panel(h('h2',{},'Oído y articulación'));
    const challenges={
      unison:['Bend al unísono','Mantén el La de la primera cuerda, traste 5. En la segunda, sube el Sol del traste 8 un tono hasta que las dos notas coincidan. Escucha cómo disminuyen los batidos.'],
      rake:['Rake','Apaga las cuerdas 4, 3 y 2. Arrastra la púa por ellas hasta atacar el La de la primera cuerda, traste 5. Conserva solo la nota final.'],
      muted:['Notas muertas','Alterna dos golpes apagados en la segunda cuerda con el Sol del traste 8. Mantén la subdivisión al quitar y aplicar presión.'],
      free:['Respuesta musical','Canta una frase de cinco notas. Encuéntrala en una cuerda y después en otra zona. Repite con un final diferente.'],
    };
    const task=h('p');
    let active;
    function choose(id) {
      active=id;
      task.textContent=challenges[id][1];
    }
    choose(Object.hasOwn(challenges,c.ear)?c.ear:'unison');
    const status=hint('Escucha tu ejecución o graba una toma. Esta práctica se evalúa a oído.');
    function mark(passed){
      const saved=recordAttempt(storage,{source:'Autoevaluación',title:challenges[active][0],
        route:['academy',{area:'expression',ear:active}],score:passed?100:0});
      status.textContent='Resultado guardado · próximo repaso '+saved.due;
      progress();
    }
    box.append(field('Ejercicio',select(Object.entries(challenges).map(([value,[label]])=>({value,label})),active,choose)),task,
      row(btn('Oír el unísono',async()=>{
        await engine.ensure();
        if(disposed) return;
        const now=engine.time+.04;
        engine.pluck(69,now,{dur:2.2,vel:.7});
        engine.pluck(67,now+.22,{dur:1.9,vel:.7,bend:2});
      }),btn('Grabar y revisar',()=>go('recorder')),btn('Me salió',()=>mark(true)),btn('Repetir',()=>mark(false))),status);
    return box;
  }
  function render(){
    cancel();
    progress();
    nav.replaceChildren(...Object.entries(areas).map(([id,label])=>btn(label,()=>switchArea(id),id===c.area)));
    const related=row(...links[c.area].map(([label,id,p])=>btn(label,()=>go(id,p))));
    if(c.area==='scales') related.prepend(btn('Conectando los patrones',()=>go('connections',{root:c.root,scale:c.scale})));
    page.replaceChildren();
    if(c.area==='expression'){
      const groups=[['Afinación y recorrido',['bend','release','prebend','stair']],['Vibrato',['vibrato','delayed','grow']],['Bend con vibrato',['combined','resolve','preVib','phrase']],['Articulación',['hammer','pull','legato','trill','slide']]];
      groups.push(['Articulaciones combinadas',['slideDown','slideVib','slideBend','hammerOpen','double','chain','bendPull']],
        ['Dinámica y fraseo',['dynamics','accent','grace','swell']]);
      page.append(...groups.map(([name,ids])=>panel(h('h2',{},name),row(...ids.map(kind=>btn(gestures[kind],()=>go('bendlab',{kind})))))));
      page.append(earPractice());
    } else if(c.area==='technique'){
      const history=storage.get('speed-history',{});
      const scores=list(4).map(i=>history['escape:'+i+':2']?.best??0);
      const weakest=scores.indexOf(Math.min(...scores));
      const names=['Trémolo','Tras ↑','Tras ↓','Tres por cuerda'];
      page.append(panel(h('h2',{},'Diagnóstico de púa'),
        hint('Prueba las cuatro variantes a dos notas por pulso. Compara tus registros limpios. La dirección del escape requiere observación visual.'),
        row(...scores.map((v,i)=>btn(names[i]+' · '+(v?v+' bpm':'Probar'),()=>go('drills',{drill:'escape',variant:i,sub:2}),i===weakest))),
        hint(scores.every(Boolean)?'Menor registro · '+names[weakest]+'. Aísla cuatro notas del cruce antes de ampliar el patrón.':'Completa las pruebas para comparar los registros.')));
      const ids=['escape','alt-chromatic','string-crossing','eco-steps','economy','sweep-steps','sweep','hybrid','skipping','tremolo','legato','trill','tapping','muting','rock-chug','fs-arpeggio'];
      for (const id of ids){
        const d=DRILL_LIST.find(x=>x.id===id);
        const variants=drillVariants(d);
        page.append(panel(h('strong',{},d.title),hint(d.tip??d.desc),row(...(variants.length?variants:['Practicar']).map((label,variant)=>btn(label,()=>go('drills',{drill:id,variant}))))));
      }
    } else practice();
    page.append(related);
  }

  function practice(){
    const {area,topic}=c;
    const fields=h('div',{style:'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:12px'});
    const active={area,topic};
    function control(key,label,items) {
      if(!items.some(x=>String(x.value??x)===String(c[key]))) c[key]=items[0].value??items[0];
      active[key]=c[key];
      fields.append(field(label,select(items,c[key],v=>{
        c[key]=typeof c[key]==='number'?Number(v):v;
        render();
      })));
    }
    control('topic','Reto',options(lessons[area]));
    if(topic!=='open') control('root','Referencia',list(12).map(value=>({value,label:solfege(value)})));
    if(area==='scales'||['echo','degrees'].includes(topic)){
      const choices=topic==='mode'?modes.map(id=>scales.find(q=>q.id===id)):scales;
      control('scale','Escala',choices.map(x=>({value:x.id,label:x.label})));
    }
    if(['intervals','invisible','zone','mode','degrees'].includes(topic)) control('from','Primer traste',list(16));
    if(['intervals','invisible'].includes(topic)) control('degree','Intervalo',options(intervals).slice(1));
    if(topic==='diatonic') control('degree','Grado',options(['I','ii','iii','IV','V','vi','vii°']));
    if(area==='harmony'||['landing','arpeggio'].includes(topic)){
      control('set','Cuerdas',list(topic==='open'?3:4).map(value=>({value,label:setName(value)})));
      if(topic!=='open') control('inv',topic==='function'?'Función':'Inversión',options(topic==='function'?['Fundamental','Tercera','Quinta']:['Fundamental','Primera','Segunda']));
      if(['inversion','function','morph'].includes(topic)) control('quality','Tríada',options(QUALITY_LABEL));
    }
    if(topic==='horizontal') control('string','Cuerda',list(6).map(value=>({value,label:(value+1)+'ª'})));
    if(['echo','sequence','box','diagonal','bridge','layers','intruders','missing'].includes(topic)) control('pos','Posición',list(countPositions(c.scale)).map(value=>({value,label:'P'+(value+1)})));
    if(topic==='sequence') {
      control('pattern','Patrón',Object.entries(PATTERNS).map(([value,p])=>({value,label:p.label})));
      control('direction','Dirección',options({up:'Ascendente',down:'Descendente',both:'Ida y vuelta'}));
    }
    if(['echo','intruders','missing'].includes(topic))active.seed=c.seed;
    const q=challenge(c);
    progress();
    const title=lessons[area][topic]+' · '+q.prompt;
    const stage=panel(h('strong',{},q.prompt));
    const board=h('div',{style:'overflow-x:auto;padding-bottom:8px'});
    const status=h('p',{class:'hint','aria-live':'polite'});
    const actions=row();
    const result=h('div',{class:'stack'});
    const counter=h('progress',{value:0,max:q.notes.length,style:'width:100%'});
    const start=performance.now();
    const round=epoch;
    const guidance=['Examen sin ayudas','Solo fundamentales','Guía paso a paso','Ver todos los intervalos','Ver todas las notas'];
    const guideSelect=select(options(guidance),0,v=>{
      if(recording||finished)return;
      help=Number(v);
      aided ||= help>0;
      status.textContent=guidance[help];
      paint();
    });
    let aided=false, finished=false, recording=false, mistakes=0, help=0;
    let invisible=false;
    const hits=[];
    function check(n){
      if(finished||recording) return;
      engine.ensure().then(()=>{if(!disposed)engine.pluck(n.midi,engine.time+.02,{dur:.45});});
      if(!q.ordered && hits.includes(cell(n))) return;
      const valid=q.ordered?cell(q.notes[hits.length])===cell(n):q.notes.some(x=>cell(x)===cell(n));
      if(valid) hits.push(cell(n));
      else mistakes++;
      status.textContent=(valid?'✓ ':'Revisa '+solfege(n.midi%12)+' · ')+hits.length+' de '+q.notes.length+' · '+mistakes+' fallos';
      counter.value=hits.length;
      paint();
      if(hits.length===q.notes.length) finish(Math.round(100*hits.length/(hits.length+mistakes)),'Mástil');
    }
    function paint(){
      const grid=h('div',{style:'display:grid;grid-template-columns:32px repeat('+(q.high-q.low+1)+',minmax(38px,1fr));min-width:max-content;gap:2px;align-items:center'});
      const frets=list(q.high-q.low+1,q.low);
      grid.append(h('span'),...frets.map(f=>h('small',{style:'text-align:center'},String(f))));
      tuning.forEach((m,s)=>{
        grid.append(h('strong',{},(s+1)+'ª'));
        for(const f of frets){
          const n={s,f,midi:m+f};
          const key=cell(n);
          const hit=hits.includes(key);
          const model=q.guide.some(a=>cell(a)===key)&&!invisible;
          const pool=q.pool.some(a=>cell(a)===key);
          const iv=mod(n.midi-(topic==='open'?0:c.root),12);
          const target=q.notes.some(a=>cell(a)===key);
          const next=q.ordered && cell(q.notes[hits.length]??{})===key;
          const reveal=target && (finished||help>=3||(help===2&&(q.ordered?next:cell(q.notes.find(a=>!hits.includes(cell(a)))??{})===key))||(help===1&&iv===0));
          const role=iv===0?'#ab3841':[3,4].includes(iv)?'#315ea8':iv===7?'#147b60':'#a9520c';
          const color=hit?'#147b60':reveal?(help>=3?role:'#a9520c'):model||pool?'#3666a7':'transparent';
          const mark=hit && !finished?'✓':reveal?(next&&help===2?'▶':help===3?intervals[iv]:solfege(n.midi%12)):pool?'●':model?'◆':'·';
          grid.append(h('button',{type:'button','aria-label':(s+1)+'ª cuerda, traste '+f+' '+mark,
            style:'height:36px;border-radius:8px;cursor:pointer;border:1px solid var(--line);font-size:13px;font-weight:650;background:'+(color==='transparent'?'linear-gradient(transparent 48%,var(--line) 48% 52%,transparent 52%)':color)+';color:'+(color==='transparent'?'var(--ink-muted)':'white'),
            onClick:()=>check(n)},mark));
        }
      });
      board.replaceChildren(grid);
    }
    function finish(score,source) {
      finished=true;
      const seconds=Math.round((performance.now()-start)/100)/10;
      const rowData=recordAttempt(storage,{score,source,seconds,aided,title,route:['academy',active]});
      ctx.logSeconds(Math.min(180,seconds));
      result.append(h('strong',{},score+'/100 · '+source+(aided?' con ayuda':'')+' · '+seconds+' s'),
        hint('Próximo repaso · '+rowData.due+' · '+rowData.hits+' de '+rowData.count+' intentos superados sin ayuda.'));
      progress();
      paint();
    }
    async function model(){
      if(recording) return;
      clearInterval(playing);
      if(topic!=='echo') aided=true;
      await engine.ensure();
      if(epoch!==round) return;
      let i=0;
      const tick=()=>{
        if(i>=q.notes.length) {clearInterval(playing);return;}
        const ch=q.chords.length?q.chords[Math.floor(i/(q.notes.length/q.chords.length))]:null;
        if(ch && i%(q.notes.length/q.chords.length)===0) {
          for(const d of [0,ch.typeId==='m'?3:4,7]) engine.pluck(48+ch.rootPc+d,engine.time+.01,{dur:1.4,vel:.28});
        }
        engine.pluck(q.notes[i].midi,engine.time+.02,{dur:.48,vel:.8});
        status.textContent='Modelo · '+(++i)+' / '+q.notes.length+(ch?' · '+ch.name:'');
      };
      tick();
      playing=setInterval(tick,60000/bpm);
    }
    async function listen(){
      if(recording||finished||hits.length) {status.textContent='Pulsa Reintentar para iniciar una toma nueva.';return;}
      clearInterval(playing);
      recording=true;
      const beat=60/bpm;
      const sequence=q.ordered?q.notes:[...q.notes].sort((a,b)=>a.midi-b.midi||b.s-a.s);
      const measured=sequence.map(()=>[]);
      try {
        status.textContent='Esperando permiso de micrófono…';
        const track=await mic.capture(beat*sequence.length,(t,freq)=>{
          if(t<0){status.textContent='Prepárate… '+Math.ceil(-t);return;}
          const k=Math.floor(t/beat);
          if(!measured[k])return;
          status.textContent='Toca · '+(k+1)+' / '+sequence.length;
          if(t/beat-k>.12 && t/beat-k<.92) measured[k].push(freq?freqToMidi(freq):null);
          counter.value=k+1;
        },3);
        if(!track||round!==epoch)return;
        if(!track.some(p=>p.freq)){status.textContent='No he detectado notas. Revisa la entrada.';return;}
        const errors=sequence.flatMap((n,i)=>{
          const a=measured[i];
          return a.length && a.filter(v=>v!=null&&Math.abs(v-n.midi)<.45).length/a.length>=.5?[]:[i+1];
        });
        status.textContent=errors.length?'Revisa los pulsos '+errors.join(', '):'Todas las alturas coinciden.';
        result.append(btn('Escuchar mi toma',()=>mic.play()));
        finish(Math.round(100*(1-errors.length/sequence.length)),'Micrófono');
      } catch {
        status.textContent='No he podido medir la toma. Comprueba los permisos del micrófono.';
      } finally {recording=false;}
    }
    function next(random=false){
      if(recording)return;
      if(random){
        for(const [key,n] of Object.entries({root:12,set:topic==='open'?3:4,inv:3,pos:countPositions(c.scale),string:6,from:13})) if(key in active)c[key]=Math.floor(Math.random()*n);
      } else if(topic==='mode')c.scale=modes[(modes.indexOf(c.scale)+1)%7];
      else if('inv' in active) {
        c.inv=(c.inv+1)%3;
        if(c.inv===0)c.set=(c.set+1)%4;
      } else if(topic==='open') c.set=(c.set+1)%3;
      else if('seed' in active)c.seed++;
      else if('pos' in active)c.pos=(c.pos+1)%countPositions(c.scale);
      else if('string' in active)c.string=(c.string+1)%6;
      else c.root=(c.root+7)%12;
      render();
    }
    if(topic==='invisible') hideTimer=setTimeout(()=>{invisible=true;paint();},1800);
    paint();
    status.textContent=q.ordered?'Toca en orden. Puedes repetir una casilla.':'Marca las '+q.notes.length+' casillas en cualquier orden.';
    actions.append(btn('▶ Escuchar',model),field('Pulsos/min',select([45,60,70,80,90,100,120],bpm,v=>{if(!recording)bpm=+v;})),field('Apoyo visual',guideSelect),
      btn('Pista',()=>{
        if(recording||finished)return;
        aided=true;
        help=(help+1)%guidance.length;
        guideSelect.value=String(help);
        status.textContent=guidance[help];
        paint();
      }));
    if(topic!=='intruders')actions.append(btn('Tocar con micro',listen));
    stage.append(status,counter,board,actions,
      hint('Azul · referencia. Naranja · ayuda. Verde · acierto. Afinación estándar. '+(topic==='intruders'?'':'Con micro, toca una nota por pulso '+(q.ordered?'en orden.':'de grave a agudo.')+' Solo se comprueba la altura.')),
      result,row(btn('Reintentar',render),btn('Aleatorio',()=>next(true)),btn('Siguiente',()=>next(),true)));
    page.append(panel(fields),stage);
  }

  root.append(header('Entrenamiento','Academia de guitarra','Practica sin ayuda y repasa en días distintos. El 85 % sin pistas permite espaciar el siguiente repaso.'),journal,nav,page);
  const p=ctx.params;
  if(Object.hasOwn(areas,p.area))c.area=p.area;
  if(!Object.hasOwn(lessons[c.area]??{},p.topic)) switchArea(c.area);
  else {
    for(const k of Object.keys(c)) if(k in p)c[k]=typeof c[k]==='number'?Number(p[k])||0:p[k];
    render();
  }
}

export default {id:'academy',title:'Academia de guitarra',group:'practice',icon:'◎',isNew:true,
  summary:'Mástil, armonía, escalas, técnica, expresión y aplicación musical con repaso personalizado.',mount};
