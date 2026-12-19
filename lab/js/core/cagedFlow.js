import { positions } from './connections.js';
import { TUNINGS, mod } from './music.js';
import { beatsToAlphaTex } from './alphatex.js';
import { assignFingers } from './fretfinger.js';

export const tuning = TUNINGS.standard.midi;
export const keys = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
export const materials = {triad:'Arpegio',pentatonicMajor:'Pentatónica',major:'Escala mayor'};
export const modes = {
  links:'Enlaces por cuerda', horizontal:'Horizontal', diagonal:'Diagonal', vertical:'Vertical',
  return:'Ida y vuelta', layers:'Capas', improv:'Improvisación guiada',
};
export const routine = [
  [3,'vertical','triad'], [3,'horizontal','triad'], [4,'diagonal','triad'],
  [4,'diagonal','pentatonicMajor'], [3,'diagonal','major'], [3,'improv','major'],
];
const bridges = {C:[1], A:[4], G:[2], E:[5,0], D:[3]};
export const degrees = [1,0,2,0,3,4,0,5,0,6,0,7];
const span = n => Array.from({length:n},(_,i)=>i);
const finger = (f,zone) => Math.min(4,Math.max(1,f-zone.from+1));

// Transponemos las frases de Re por la tónica de la cuerda del enlace.
// Cada pareja es [cuerda (1–6), traste]. El slide ocupa las corcheas 4 y 5.
const phrases = [
  [[4,12],[3,11],[2,10],[1,10],[1,14],[2,15],[3,14],[4,12]],
  [[5,5],[4,4],[3,2],[2,3],[2,7],[1,5],[2,7],[3,7]],
  [[6,10],[5,9],[4,7],[3,7],[3,11],[2,10],[1,10],[2,10]],
  [[1,14],[2,15],[3,14],[4,12],[4,16],[3,14],[2,15],[1,14]],
  [[2,7],[3,7],[4,7],[5,5],[5,9],[4,7],[3,7],[2,7]],
  [[3,11],[4,12],[5,12],[6,10],[6,14],[5,12],[4,12],[3,11]],
];

function note(root,s,f,zone) {
  const midi=tuning[s]+f;
  return {s,f,midi,degree:degrees[mod(midi-root,12)],finger:finger(f,zone),shape:zone.id};
}

// Cuatro notas que parten del enlace. En los extremos se invierte el sentido.
function half(zone,s,f,dir) {
  const notes=zone.notes;
  const i=notes.findIndex(n=>n.s===s && n.f===f);
  if(i<0) throw Error('Enlace fuera de la forma '+zone.id);
  if(!notes[i+dir*3]) dir=-dir;
  return span(4).map(k=>notes[i+dir*k]);
}

function bridge(root,a,b,s,material) {
  const tonic=a.notes.find(n=>n.s===s && n.interval===0).f;
  let notes;
  if(material==='triad') {
    const shift=tonic-phrases[s][3][1];
    notes=phrases[s].map(([str,f],i)=>note(root,str-1,f+shift,i<4?a:b));
  } else {
    const dir=s>=3 ? 1 : -1;
    const from=material==='major' && s%2===0 ? tonic : tonic+2;
    const left=half(a,s,from,dir).reverse();
    const right=half(b,s,from+2,-dir);
    notes=[...left,...right].map((n,i)=>note(root,n.s,n.f,i<4?a:b));
  }
  notes[3].slide=true;
  notes[3].finger=notes[4].finger=Math.round((notes[3].finger+notes[4].finger)/2);
  return notes;
}

function reverse(notes) {
  return notes.slice().reverse().map((n,i)=>({...n,slide:!!notes[notes.length-2-i]?.slide}));
}

function walk(root,zone,count) {
  const last=zone.notes.length-1;
  return span(count).map(i=>{
    const n=zone.notes[last-Math.abs(i%(2*last)-last)];
    return note(root,n.s,n.f,zone);
  });
}

export function stringGroups(size,adjacent=false) {
  const groups=[];
  function extend(group,start) {
    if(group.length===size) {groups.push(group); return;}
    for(let s=start;s<6;s++) {
      extend([...group,s],s+1);
      if(adjacent && group.length)break;
    }
  }
  extend([],0);
  return groups;
}

// Al compartir una única nota de tríada, ampliar la salida o la llegada
// hasta el grado vecino. Nunca deslizar al mismo traste ni desde el aire.
function crossing(root,a,b,s) {
  const left=a.notes.filter(n=>n.s===s),right=b.notes.filter(n=>n.s===s);
  const pairs=left.flatMap(x=>right.filter(y=>y.f>x.f).map(y=>[x.f,y.f]));
  const middle=(a.to+b.from)/2;
  const cost=([x,y])=>Math.abs((x+y)/2-middle)+.65*(y-x);
  const extended=!pairs.length;
  if(extended) {
    const shared=left[0].f;
    for(const f of span(19).map(i=>i+1)) {
      if(f===shared || ![0,4,7].includes(mod(tuning[s]+f-root,12)))continue;
      pairs.push([Math.min(shared,f),Math.max(shared,f)]);
    }
  }
  const [x,y]=pairs.sort((p,q)=>Number(p[1]-p[0]>4)-Number(q[1]-q[0]>4)||cost(p)-cost(q))[0];
  const from=note(root,s,x,a),to=note(root,s,y,b);
  from.finger=to.finger=Math.round((from.finger+to.finger)/2);
  return [{...from,slide:true,extended},{...to,extended}];
}

function connectionBar(root,a,b,s) {
  const [x,y]=crossing(root,a,b,s);
  function approach(zone,end) {
    const anchor=zone.notes.filter(n=>n.s===s).sort((p,q)=>Math.abs(p.f-end.f)-Math.abs(q.f-end.f))[0];
    const line=half(zone,s,anchor.f,s<3?-1:1).slice(1);
    // Tras una extensión, entrar en la forma por la nota más próxima.
    if(Math.abs(line[0].f-end.f)>4 && Math.abs(line[1].f-end.f)<Math.abs(line[0].f-end.f))
      [line[0],line[1]]=[line[1],line[0]];
    return line.map(n=>note(root,n.s,n.f,zone));
  }
  return [...approach(a,x).reverse(),x,y,...approach(b,y)];
}

// Quinta → tónica: dividir el tiempo de la quinta, sin desplazar el pulso
// de la tónica. En sentido inverso se invierte también la articulación.
function shortenFifths(notes,pure) {
  const result=[];
  for(let i=0;i<notes.length;i++) {
    const n=notes[i], next=notes[i+1];
    if(!n.slide || Math.abs(next.f-n.f)<=4) {
      result.push({...n});
      continue;
    }
    const up=n.f<next.f;
    const fifth=up?n:next, tonic=up?next:n;
    if(pure) {
      result.push({...n,slide:false,shift:true,finger:up?1:4},{...next,shift:true,finger:up?4:1});
    } else {
      const dur=2*(fifth.dur??8);
      const start={...fifth,dur,slide:true,finger:1};
      const pass={...start,f:fifth.f+2,midi:fifth.midi+2,degree:6,passing:true,slide:false};
      const group=[start,pass,{...tonic,slide:false,finger:4}];
      result.push(...(up?group:reverse(group)));
    }
    i++;
  }
  return result;
}

export function buildFlow({root=2,material='triad',mode='diagonal',string,strings=1,group='all',shape='all',down=false,pure=false}={}) {
  // Empezar por la primera forma cerrada mantiene el recorrido dentro de 24 trastes.
  const first=[...'CAGED'].map(id=>positions(root,'triad',id,1)[0])
    .filter(z=>z.from>0).sort((a,b)=>a.from-b.from)[0].id;
  const zones=Object.fromEntries(Object.keys(materials).map(m=>[m,positions(root,m,first,6)]));
  const parts=[];
  const add=(notes,a,b,m)=>parts.push({notes,a,b,material:m});
  if(mode==='horizontal'||mode==='links') {
    const edges=span(5).map(i=>zones[material].slice(i,i+2));
    if(down) edges.reverse();
    const orient=ns=>down?reverse(ns):ns;
    function append(a,b,notes,block) {
      parts.push({notes,a:down?b.id:a.id,b:down?a.id:b.id,material,block});
    }
    if(mode==='links') {
      for(const [a,b] of edges) for(const s of tuning.keys())
        append(a,b,orient(connectionBar(root,a,b,s)),a.id+b.id);
    } else {
      const groups=string!=null?[[string]]:group==='all'?stringGroups(strings,true):[group.split('-').map(Number)];
      for(const set of groups) for(const [a,b] of edges) {
        const notes=set.flatMap((s,i)=>{
          const pair=orient(crossing(root,a,b,s));
          // Una cuerda: slide de corcheas, luego las dos alturas con púa.
          if(set.length===1){
            // Contestar desde la sexta evita repetir el salto largo con púa.
            const answer=!pure && Math.abs(pair[0].f-pair[1].f)>4
              ? {...note(root,s,Math.min(...pair.map(n=>n.f))+2,down?b:a),passing:true}
              : pair[0];
            return [...pair,{...answer,slide:false,dur:4},{...pair[1],dur:2}];
          }
          return pair.map(n=>({...n,dur:set.length===2||i===0?4:8}));
        });
        append(a,b,notes,set.join('-'));
      }
    }
  } else {
    for(let i=0;i<5;i++) {
      const a=zones[material][i], b=zones[material][i+1];
      if(mode==='vertical') {
        if(shape==='all'||shape===a.id) add(walk(root,a,8*Math.ceil(a.notes.length/8)),a.id,a.id,material);
        continue;
      }
      if(mode==='layers') {
        for(const m of Object.keys(materials)) add(walk(root,zones[m][i],8),a.id,a.id,m);
      }
      const links=bridges[a.id].map(s=>bridge(root,a,b,s,material));
      if(mode==='layers' && links.length===2) {
        add([...links[0].slice(2,6),...links[1].slice(2,6)],a.id,b.id,material);
      } else {
        for(const notes of links) add(notes,a.id,b.id,material);
      }
    }
  }
  const back=parts.slice().reverse().map(p=>({...p,a:p.b,b:p.a,notes:reverse(p.notes)}));
  const route=down && !['horizontal','links'].includes(mode) ? back : parts;
  if(mode==='return') {
    // Variación de respuesta: cambiar la entrada y la salida, conservando el enlace.
    for (const p of down?parts:back) {
      const notes=[0,2,1,3,4,6,5,7].map(i=>p.notes[i]);
      route.push({...p,notes});
    }
  }
  const events=route.flatMap((p,section)=>{
    p.notes=shortenFifths(p.notes,pure).map(n=>({...n,section,material:p.material}));
    return p.notes;
  });
  const last=events.at(-1);
  const tonic=zones.triad.filter(z=>mode==='horizontal'||z.id===last.shape)
    .flatMap(z=>z.notes).filter(n=>n.interval===0 && (mode!=='horizontal'||n.s===last.s))
    .sort((a,b)=>Math.abs(a.f-last.f)+Math.abs(a.s-last.s)*2-Math.abs(b.f-last.f)-Math.abs(b.s-last.s)*2)[0];
  const endZone=zones.triad.find(z=>z.notes.includes(tonic));
  events.push({...note(root,tonic.s,tonic.f,endZone),section:last.section,material:last.material,resolve:true});
  assignFingers(events,i=>events[i-1].slide?'S':null,(n,finger)=>
    (n.shift?Math.abs(finger-n.finger)*6:0)+(n.slide&&finger===4?4:0)+(n.passing?(finger-1)*5:0));
  let beat=0;
  events.forEach((n,i)=>{
    n.dur=n.resolve?1:n.dur??8;
    n.beat=beat;
    beat+=4/n.dur;
    n.linked=!!events[i-1]?.slide;
    n.pick=n.linked?'':Math.round(n.beat*2)%2?'U':'D';
  });
  return {events,route,zones};
}

export function flowTex(events,bpm,title,root=2) {
  const beats=events.map(n=>({
    notes:[{...n,tech:n.slide?['/']:[]}], pick:n.pick, dur:n.dur,
  }));
  return beatsToAlphaTex(beats,{title,tempo:bpm,showFingers:true,showPicking:true})
    .replace('\\ts 4 4', '\\ts 4 4 \\ks '+keys[root]);
}
