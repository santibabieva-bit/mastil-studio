import { createNoteCollection, mod, pcName, solfege, TUNINGS } from './music.js';
import { candidates, setName, QUALITY_LABEL, diatonic } from './triadex.js';
import { buildSequence, ladderPerString, ladderSingleString, rootPosition } from './exercises.js';
import { qualityOptions } from '../../../src/theory.js';

export const areas = { neck:'Mástil', harmony:'Armonía', scales:'Escalas', technique:'Técnica', expression:'Expresión', play:'Aplicación musical' };
export const lessons = {
  neck: { roots:'Todas las octavas', intervals:'Desde una referencia', invisible:'Fundamental invisible', degrees:'Secuencia de grados' },
  harmony: { open:'Dentro del Do abierto', inversion:'Doce formas', function:'Una nota, tres funciones', morph:'Transformar la tríada', diatonic:'Tríadas de la tonalidad' },
  scales: { horizontal:'Una cuerda', box:'Reconstruir la posición', bridge:'Puente entre posiciones', zone:'Tonalidades en una zona', mode:'Modos paralelos', missing:'Completar huecos', intruders:'Quitar intrusos', layers:'Añadir grados', sequence:'Secuencias', diagonal:'Cruce diagonal' },
  play: { echo:'Escucha, canta y reproduce', landing:'Resolver sobre I · vi · IV · V', arpeggio:'Arpegios sobre I · vi · IV · V' },
};
const extra = {
  majorBlues: ['Blues mayor',[0,2,3,4,7,9]],
  phrygianDominant: ['Frigia dominante',[0,1,4,5,7,8,10]],
  lydianDominant: ['Lidia dominante',[0,2,4,6,7,9,10]],
  altered: ['Alterada',[0,1,3,4,6,8,10]],
  locrian2: ['Locria ♮2',[0,2,3,5,6,8,10]],
  wholeTone: ['Tonos enteros',[0,2,4,6,8,10]],
  halfWhole: ['Disminuida semitono–tono',[0,1,3,4,6,7,9,10]],
  bebop: ['Bebop dominante',[0,2,4,5,7,9,10,11]],
};
export const scales = [...qualityOptions('scale'), ...Object.entries(extra).map(([id,[label]])=>({id,label}))];
export const intervals = ['1','♭2','2','♭3','3','4','♯4 / ♭5','5','♭6','6','♭7','7'];
export const tuning = TUNINGS.standard.midi;
const note = (s,f) => ({s,f,midi:tuning[s]+f});
export const cell = n => n.s + '/' + n.f;
const ascending = (a,b) => a.midi-b.midi || b.s-a.s;
const zone = (from,to) => tuning.flatMap((m,s)=>Array.from({length:to-from+1},(_,i)=>note(s,i+from))).sort(ascending);
export function collectionOf(root,scale) {
  const key = pcName(root).replace('♯','#');
  if (!Object.hasOwn(extra,scale)) return createNoteCollection(key,'scale',scale);
  const [label,steps] = extra[scale];
  const notes = steps.map(interval=>({interval,pc:mod(root+interval,12)}));
  return { family:{id:'scale'}, root:{pc:root}, quality:{id:scale,label}, notes, noteByPc:new Map(notes.map(n=>[n.pc,n])) };
}
export const modes = ['lydian','major','mixolydian','dorian','naturalMinor','phrygian','locrian'];
const invNames = ['estado fundamental','primera inversión','segunda inversión'];
const qualities = { maj:[0,4,7], m:[0,3,7], dim:[0,3,6], aug:[0,4,8] };
const triad = (chord,set,inv) => candidates(chord,set,{inversion:inv,maxFret:20})[0].notes.map(n=>note(n.s,n.f)).sort(ascending);
export const countPositions = scale => scale==='blues'?5:collectionOf(0,scale).notes.length;

export function challenge(c) {
  const {topic,root,scale,set,inv,quality,pos,string,degree,pattern,from,seed}=c;
  let notes, prompt, guide=[], pool=[], ordered=false, chords=[];
  const collection=collectionOf(root,scale);
  const label=solfege(root)+' '+collection.quality.label;
  const name=solfege(root)+' '+QUALITY_LABEL[quality];
  const info=' · cuerdas '+setName(set)+' · '+invNames[inv];
  const inScale=n=>collection.noteByPc.has(n.midi%12);
  const lane=zone(from,from+4);
  const home=lane.find(n=>n.midi%12===root);
  const position=k=>ladderPerString({tuning,collection,position:rootPosition(tuning,collection)+k,perString:scale==='majorBlues'?2:null}).ladder;
  const box=position(pos);
  if(topic==='roots'){
    notes=zone(0,12).filter(n=>n.midi%12===root);
    prompt='Encuentra todos los '+solfege(root)+' entre los trastes 0 y 12.';
  } else if(topic==='intervals'||topic==='invisible'){
    guide=[home];
    notes=lane.filter(n=>mod(n.midi-root,12)===degree);
    prompt='Localiza todas las apariciones de '+intervals[degree]+' respecto a '+solfege(root)+' en esta zona.';
  } else if(topic==='degrees'){
    const seq=[0,2,4,1,3].map(i=>collection.notes[i%collection.notes.length]);
    notes=seq.map(n=>lane.find(v=>v.midi%12===n.pc));
    ordered=true;
    prompt=label+' · toca '+seq.map(n=>intervals[n.interval]).join(' → ')+' en la posición más grave disponible de cada grado.';
  } else if(topic==='open'){
    guide=[note(4,3),note(3,2),note(2,0),note(1,1),note(0,0)];
    notes=guide.filter(n=>n.s>=set && n.s<=set+2);
    prompt='Extrae la tríada de Do mayor en las cuerdas '+setName(set)+' del acorde abierto.';
  } else if(topic==='function'){
    const r=mod(root-qualities[quality][inv],12);
    notes=triad({rootPc:r,typeId:quality},set,inv);
    guide=[notes[0]];
    prompt='Construye una tríada '+QUALITY_LABEL[quality]+' con '+solfege(root)+' como '+['fundamental','tercera','quinta'][inv]+' en el bajo · cuerdas '+setName(set);
  } else if(['inversion','morph','diatonic'].includes(topic)){
    const chord=topic==='diatonic'?diatonic(root)[degree%7]:{rootPc:root,typeId:quality};
    notes=triad(chord,set,inv);
    if(topic==='morph') guide=triad({rootPc:root,typeId:quality==='maj'?'m':'maj'},set,inv);
    prompt=(topic==='diatonic'?chord.roman+' de '+solfege(root)+' mayor':(topic==='morph'?'Transforma el modelo en ':'')+name)+info;
  } else if(topic==='horizontal'){
    notes=ladderSingleString({tuning,collection,stringIndex:string,maxFret:17}).ladder;
    ordered=true;
    prompt=label+' · sube por la cuerda '+(string+1)+'ª.';
  } else if(topic==='zone'||topic==='mode'){
    notes=lane.filter(inScale);
    if(topic==='mode') {
      const previous=collectionOf(root,modes[mod(modes.indexOf(scale)-1,7)]);
      guide=lane.filter(n=>previous.noteByPc.has(n.midi%12));
      prompt=previous.quality.label+' → ';
    }
    prompt=(prompt??'')+label+' · marca todas las notas entre '+from+' y '+(from+4)+'.';
  } else if(topic==='landing'||topic==='arpeggio'){
    chords=[0,5,3,4].map(i=>diatonic(root)[i]);
    notes=chords.flatMap(ch=>{
      const v=triad(ch,set,inv);
      return topic==='landing'?[v[1]]:v;
    });
    ordered=true;
    prompt=chords.map(ch=>ch.name).join(' → ')+' · '+(topic==='landing'?'Resuelve en la voz intermedia de cada tríada.':'Arpegia cada tríada de grave a agudo.')+info;
  } else {
    notes=box;
    prompt=label+' · posición '+(pos+1);
    if(topic==='sequence') {
      notes=buildSequence(box,pattern,c.direction);
      ordered=true;
    }
    if(topic==='echo'){
      notes=[0,2,1,3,4].map(i=>box[(seed+i)%box.length]);
      ordered=true;
      prompt='Escucha el modelo y repite las cinco notas de '+label+'.';
    }
    if(topic==='bridge'||topic==='diagonal'){
      const other=position((pos+1)%countPositions(scale));
      const shift=other[0].f<box[0].f ? 12 : 0;
      const next=other.map(n=>note(n.s,n.f+shift)).filter(n=>n.f<=24);
      notes=topic==='bridge'?[...box,...next.reverse()]:[...box.filter(n=>n.s>=3),...next.filter(n=>n.s<3)];
      ordered=true;
      prompt+=' → '+((pos+1)%countPositions(scale)+1)+(topic==='bridge'?' · sube y vuelve por la vecina.':' · cambia al pasar a la 3ª cuerda.');
    }
    if(topic==='missing'||topic==='layers'){
      guide=box.filter((n,i)=>topic==='missing'?(i+seed)%3!==0:[0,3,4,7].includes(mod(n.midi-root,12)));
      notes=box.filter(n=>!guide.includes(n));
      prompt+=' · completa solo las notas que faltan.';
    }
    if(topic==='intruders'){
      const frets=box.map(n=>n.f);
      const extras=zone(Math.min(...frets),Math.max(...frets)).filter(n=>!inScale(n));
      notes=Array.from({length:Math.min(3,extras.length)},(_,i)=>extras[(seed+i)%extras.length]);
      pool=[...box,...notes];
      prompt+=' · señala las notas ajenas a la escala.';
    }
  }
  const frets=[...notes,...guide,...pool].map(n=>n.f);
  const fixed=['zone','mode','intervals','invisible','degrees'].includes(topic);
  return {notes,prompt,ordered,guide,pool,chords,low:fixed?from:Math.max(0,Math.min(...frets)-1),high:fixed?from+4:Math.min(24,Math.max(...frets)+1)};
}
