import { CAGED_ORDER } from '../../../src/caged.js';
import { STD } from './cagedlayers.js';
import { cell, collectionOf, scales } from './academy.js';
import { assignFingers, slurs } from './fretfinger.js';

export const pairs = CAGED_ORDER.map((id,i)=>id+CAGED_ORDER[(i+1)%5]);
const arps = {
  triad:['Tríada mayor',[0,4,7]], minorTriad:['Tríada menor',[0,3,7]],
  maj7:['Arpegio maj7',[0,4,7,11]], min7:['Arpegio m7',[0,3,7,10]], dom7:['Arpegio 7',[0,4,7,10]],
};
export const materials = [...scales.filter(x=>!['augmented','diminished','wholeTone','halfWhole','altered'].includes(x.id)),
  ...Object.entries(arps).map(([id,[label]])=>({id,label}))];
export const lessons = {
  common:['Notas compartidas','Busca el mismo traste en la misma cuerda. Di su grado antes de tocarlo.'],
  rebuild:['Completa la forma vecina','Conserva las notas comunes y añade las que faltan en la forma de llegada.'],
  bridge:['Una cuerda','Ve hasta la primera nota fuera de la forma inicial y vuelve por el mismo camino.'],
  shift:['Cambio de mano','Desplaza la mano desde la última nota común. Prueba el mismo dedo en ambos extremos del slide.'],
  strings:['Dos cuerdas','Cruza la frontera por una cuerda y regresa por la contigua.'],
  return:['Sube y vuelve','Recorre la primera forma hasta la cuerda elegida, cambia de posición y regresa hacia las graves.'],
  diagonal:['Diagonal','Alterna grupos de dos y tres notas. Anticipa la cuerda siguiente antes de mover la mano.'],
  phrase:['Una frase, dos digitaciones','Canta el motivo y repítelo a la misma altura en otra zona. Observa qué notas cambian de cuerda.'],
  interval:['Saltos de intervalo','Canta el salto desde la tónica y busca el grado elegido en la forma vecina.'],
  harmony:['Resolución sobre acordes','Escucha el cambio de acorde cada cuatro pulsos. Resuelve en una nota del acorde nuevo.'],
  improv:['Pregunta y respuesta','Improvisa en la forma indicada. Contesta en la siguiente conservando el ritmo y termina en la nota propuesta.'],
  exam:['Prueba de conexión','Enlaza las posiciones sin pistas en el tiempo indicado. Respeta las cuerdas de salida y llegada.'],
  maze:['Laberinto','Une los extremos tocando notas de la escala en orden de traste, sin retroceder. Pasa por una nota común y cambia como máximo una cuerda por paso.'],
  infinite:['Conexiones infinitas','Repite el motivo con un nuevo punto de cruce en cada ronda.'],
};
const mod = n => (n%12+12)%12;
const asc = (a,b)=>a.midi-b.midi || b.s-a.s;
const unique = ns => [...new Map(ns.map(n=>[cell(n),n])).values()];
const range = n=>Array.from({length:n},(_,i)=>i);
const pick = (list,i)=>list[i%list.length];

// La forma E es el origen de la retícula. Cada paso CAGED avanza exactamente
// un grado pentatónico por cuerda. Las demás escalas rellenan esos límites.
export function positions(root,scale,pair,length=2,reverse=false) {
  const tones = arps[scale]?.[1] ?? collectionOf(root,scale).notes.map(n=>n.interval);
  const minor = tones.includes(3) && !tones.includes(4);
  const pent = minor?[0,3,5,7,10]:[0,2,4,7,9];
  const start = 'EDCAG'.indexOf(pair[0]) - (reverse?length-2:0);
  const rows = STD.map((m,s)=>{
    const anchor = mod(root-4) + (!minor && [2,3,4].includes(s)?-1:0);
    const boundary = k=>{
      let f=anchor+12*Math.floor(k/5);
      for(let j=0;j<(k%5+5)%5;j++) do { f++; } while(!pent.includes(mod(m+f-root)));
      if(!arps[scale] && !tones.includes(mod(m+f-root))) {
        if(tones.includes(mod(m+f-root-1))) f--;
        else f++;
      }
      return f;
    };
    return range(length+1).map(i=>boundary(start+i));
  });
  const min = Math.min(...rows.flat());
  const offset = -12*Math.floor(min/12);
  const zones=range(length).map(i=>{
    const notes=STD.flatMap((m,s)=>{
      const lo=rows[s][i]+offset;
      // Incluye los grados intermedios hasta el inicio de la cuerda siguiente.
      const beforeNext=s && !arps[scale]?STD[s-1]+rows[s-1][i]+offset-m-1:lo;
      const hi=Math.max(rows[s][i+1]+offset,beforeNext);
      return range(hi-lo+1).map(j=>lo+j).filter(f=>tones.includes(mod(m+f-root)))
        .map(f=>({s,f,midi:m+f,interval:mod(m+f-root),sharpFour:scale.startsWith('lydian')}));
    }).sort(asc);
    const frets=notes.map(n=>n.f);
    return {id:'EDCAG'[((start+i)%5+5)%5],notes,from:Math.min(...frets),to:Math.max(...frets)};
  });
  if(reverse) zones.reverse();
  return zones;
}

export function link(a,b) {
  const owns = (z,n)=>z.notes.some(x=>cell(x)===cell(n));
  const shared=a.notes.filter(n=>owns(b,n));
  return {a,b,shared,origin:a.notes.filter(n=>!owns(b,n)),target:b.notes.filter(n=>!owns(a,n)),
    all:unique([...a.notes,...b.notes]).sort(asc)};
}

export function route(edge,{lesson,string=5,seed=0,reverse=false,degree=3,order='up'}) {
  const {a,b,all,origin,target,shared}=edge;
  const row=s=>all.filter(n=>n.s===s).sort((x,y)=>(reverse?-1:1)*(x.f-y.f));
  const line=row(string);
  const adjacent=string===0?1:string-1;
  const up=a.notes.filter(n=>n.s>=string), down=b.notes.filter(n=>n.s>=string).reverse();
  const orient=ns=>order==='down'?[...ns].reverse():order==='random'?
    [...ns].sort((x,y)=>Math.sin((x.midi+x.s+seed)*53)-Math.sin((y.midi+y.s+seed)*53)):ns;
  switch(lesson) {
    case 'common': return orient(shared);
    case 'rebuild': return orient(target);
    case 'bridge': case 'shift': {
      if(line.length<2) return [];
      const exit=line.findIndex(n=>target.some(x=>cell(x)===cell(n)));
      const bridge=exit>0?line.slice(0,exit+1):line;
      return [...bridge,...bridge.slice(0,-1).reverse()];
    }
    case 'strings': return [...line,...row(adjacent).reverse()];
    case 'return': {
      const first=order==='down'?a.notes.filter(n=>n.s<=string).reverse():up;
      const last=order==='down'?b.notes.filter(n=>n.s<=string):down;
      return [...first,...last.slice(Number(cell(first.at(-1))===cell(last[0])))];
    }
    case 'diagonal': return range(6).flatMap(i=>{
      const ns=row(reverse?i:5-i);
      const size=2+(i+seed)%2;
      return i<3?ns.slice(0,size):ns.slice(-size);
    });
    case 'phrase': {
      const matches=a.notes.flatMap(x=>b.notes.filter(y=>x.midi===y.midi).map(y=>[x,y]));
      const moved=matches.filter(([x,y])=>x.s!==y.s);
      if(!moved.length) return [];
      const pivot=pick(moved,seed);
      const rest=matches.filter(([x])=>x.midi!==pivot[0].midi)
        .sort(([x],[y])=>Math.abs(x.midi-pivot[0].midi)-Math.abs(y.midi-pivot[0].midi));
      if(!rest.length) return [];
      const motif=[pivot,rest[0],rest[1]??pivot,rest[0],pivot];
      return [0,1].flatMap(i=>motif.map(pair=>pair[i]));
    }
    case 'interval': return a.notes.filter(n=>!n.interval).flatMap(n=>{
      const next=b.notes.filter(x=>x.interval===degree && x.midi>n.midi).sort(asc)[0];
      return next?[n,next]:[];
    });
    case 'maze': case 'exam': case 'infinite': {
      const crossings=shared.filter(n=>origin.some(x=>x.s===n.s)&&target.some(x=>x.s===n.s));
      if(!crossings.length) return [];
      const mid=pick(crossings,seed);
      const ns=row(mid.s);
      return lesson==='maze'?[ns[0],mid,ns.at(-1)]:ns;
    }
    default: return line;
  }
}

export function mazeMove(edge,path,next,goal,reverse) {
  const prev=path.at(-1);
  if(!edge.all.some(n=>cell(n)===cell(next))||path.some(n=>cell(n)===cell(next))) return false;
  if(prev && (Math.abs(prev.s-next.s)>1 || (next.f-prev.f)*(reverse?-1:1)<0)) return false;
  return cell(next)!==cell(goal)||path.some(n=>edge.shared.some(x=>cell(n)===cell(x)));
}

// El acompañamiento conserva la tonalidad mayor o menor de referencia.
function harmony(edge,root,minor,improv,bars,seed) {
  const progression=minor?[[0,3],[8,4],[3,4],[10,4]]:[[0,4],[9,3],[5,4],[7,4]];
  const steps=[];
  const span=improv?(bars||pick([1,4,2],seed))*4:4;
  for(let i=0;i<span*(improv?2:4);i++){
    const [base,third]=progression[Math.floor(i/4)%4];
    const pad=[0,third,7].map(x=>48+mod(root+base)+x);
    const zone=Math.floor(i/span)%2?edge.b:edge.a;
    const chord=zone.notes.filter(n=>pad.some(m=>m%12===n.midi%12));
    const n=pick(chord.length?chord:zone.notes, seed+Math.floor(i/4)+(improv?0:i%4));
    steps.push({...n,zone:zone.id,chordRoot:pad[0],minor:third===3,pad:i%4?null:pad});
  }
  return steps;
}

export function buildRun(cfg) {
  const {root,scale,pair,length,reverse,lesson,seed,art,bars}=cfg;
  const zones=positions(root,scale,pair,length,reverse);
  const edges=zones.slice(1).map((b,i)=>link(zones[i],b));
  const minor=zones.some(z=>z.notes.some(n=>n.interval===3))&&!zones.some(z=>z.notes.some(n=>n.interval===4));
  const events=[];
  let attacks=0;
  for(const [index,edge] of edges.entries()){
    let seq=['harmony','improv'].includes(lesson)
      ?harmony(edge,root,minor,lesson==='improv',bars,seed)
      :route(edge,{...cfg,seed:seed+index});
    if(length>2 && ['bridge','shift'].includes(lesson)) {
      // Continúa desde la última nota tocada, sin reiniciar cada pareja.
      const last=events.at(-1);
      seq=edge.all.filter(n=>n.s===cfg.string && (!last||(n.f-last.f)*(reverse?-1:1)>0));
      if(reverse) seq.reverse();
    }
    if(!seq.length) return {zones,edges,events:[]};
    for(const n of seq){
      const prev=events.at(-1);
      const connected=prev?.s===n.s && prev.f!==n.f && (prev.edge===index||['bridge','shift'].includes(lesson));
      const crossing=connected && [prev,n].some(x=>edge.target.some(y=>cell(x)===cell(y)));
      const technique=crossing && art==='slide' && prev.f && n.f?'S':
        connected && art==='legato'?(prev.f<n.f?'H':'P'):null;
      const zone=n.zone??(edge.target.some(x=>cell(x)===cell(n))?edge.b.id:edge.a.id);
      const from=zone===edge.a.id?edge.a.from:edge.b.from;
      const finger=Math.max(1,Math.min(4,n.f-Math.max(1,from)+1));
      events.push({...n,zone,edge:index,art:technique,finger});
    }
  }
  assignFingers(events,i=>events[i].art);
  events.forEach((n,i)=>{
    // Si la mano no permite el ligado, la nota se pulsa: ahí cambia la posición.
    if((n.art==='H'||n.art==='P') && !slurs(events[i-1],n,n.art)) n.art=null;
    n.pick=n.art?null:attacks++%2?'U':'D';
  });
  return {zones,edges,events};
}

