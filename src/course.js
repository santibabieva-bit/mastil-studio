import { OPEN_MIDI } from './caged.js';
import { createNoteCollection, SHARP_NAMES } from './theory.js';

export const sol = name => ({ A:'La', B:'Si', C:'Do', D:'Re', E:'Mi', F:'Fa', G:'Sol' })[name[0]] + name.slice(1);
export const degrees = ['1','♭2','2','♭3','3','4','♯4','5','♭6','6','♭7','7'];
export const intervals = ['tónica','segunda menor','segunda mayor','tercera menor','tercera mayor','cuarta justa','tritono','quinta justa','sexta menor','sexta mayor','séptima menor','séptima mayor'];

// Cada pareja indica cuerda (1 = prima) y traste. Se conservan las repeticiones musicales.
export const lessons = [
  ['Encuentra los tres La','A','naturalMinor',5,[0],[[6,5],[4,7],[1,5]],
   'Toca el La grave con el índice. Salta a la cuarta cuerda con el anular y termina en la primera con el índice.',
   'La primera y la sexta cuerda están afinadas en Mi. En el mismo traste comparten nombre. El La de la cuarta queda una octava por encima del grave.',
   'Vuelve de agudo a grave sin mirar las marcas. Canta cada nota antes de tocarla.'],
  ['Escucha la quinta','A','naturalMinor',5,[0,7],[[6,5],[5,7],[4,7],[5,7],[6,5]],
   'Mantén el índice en La y coloca el anular una cuerda más abajo en el traste 7. Alterna La y Mi.',
   'Mi está siete semitonos por encima de La. Juntas forman una quinta justa. Todavía no oímos si el acorde es mayor o menor.',
   'Toca La y Mi juntos y luego por separado. Termina en el La de la cuarta cuerda.'],
  ['Dale color menor','A','naturalMinor',5,[0,3,7],[[6,5],[6,8],[5,7],[4,7]],
   'Añade Do con el meñique. Toca La, Do y Mi por separado, dejando espacio entre notas.',
   'Do queda tres trastes por encima de La en la misma cuerda. Es la tercera menor. Con la quinta forma la tríada de La menor.',
   'Cambia Do por Do sostenido en el traste 9 y escucha cómo cambia el acorde.'],
  ['Tu primera frase','A','pentatonicMinor',5,null,[[6,5],[6,8],[5,5],[5,7],[4,5],[4,7]],
   'Usa el índice en el 5, el anular en el 7 y el meñique en el 8. Aprende primero dos notas por cuerda.',
   'Al añadir Re y Sol a la tríada obtienes cinco notas. Puedes crear movimiento con ellas y descansar en La.',
   'Improvisa con La, Do y Re durante cuatro pulsos. Repite cambiando solo el ritmo.'],
  ['Une dos posiciones','A','pentatonicMinor',5,null,[[4,7],[4,10],[3,7],[3,9],[2,8],[2,10]],
   'Empieza con el índice en el 7. Al llegar a la segunda cuerda, desplaza la mano un traste a la derecha.',
   'El La del traste 7 pertenece a las dos zonas. Es un punto de enlace para cambiar de posición sin interrumpir la frase.',
   'Enlaza el final de la frase anterior con esta subida. Prueba también el camino inverso.'],
  ['Dos formas de La','A','major',5,[0,4,7],[[4,7],[3,6],[2,5],[3,9],[2,10],[1,9]],
   'Toca los tres primeros sonidos y para. Desplaza la mano y toca los tres siguientes. Busca el La en cada grupo.',
   'CAGED organiza el mástil con cinco formas de acorde. Aquí usas fragmentos de las formas de Mi y Re. Las dos contienen La, Do♯ y Mi en distinto orden.',
   'Arpegia cada grupo y después toca sus tres cuerdas a la vez.'],
  ['Mismas notas, otro centro','C','major',5,null,[[6,8],[5,5],[5,7],[5,8],[4,5],[4,7],[3,5]],
   'Sube desde Do hasta La y salta a Do. Repite la frase y termina esta vez en La.',
   'Do mayor y La menor natural comparten siete notas. El acompañamiento y las notas de reposo ayudan a oír cuál es el centro.',
   'En Explorar alterna Do mayor y La menor natural. Localiza las notas que cambian de función.'],
  ['Sigue el cambio de acorde','C','major',5,[0,4,7,9],[[6,8],[5,7],[4,5],[5,7],[6,5],[6,8],[5,7],[6,5]],
   'Cuenta cuatro pulsos para Do mayor y cuatro para La menor. Acentúa la primera nota de cada grupo.',
   'Do y Mi son comunes a los dos acordes. El bajo cambia de Do a La y hace audible el cambio de armonía.',
   'Con la base activa, mantén Mi durante el cambio y resuelve en La.'],
  ['Descubre el dórico','A','dorian',4,null,[[4,7],[3,4],[3,5],[3,7],[2,5],[2,7],[2,8],[1,5]],
   'Sube desde La y detente en Fa♯, segunda cuerda, traste 7. Escucha su tensión antes de seguir a Sol.',
   'El modo dórico tiene tercera menor y sexta mayor. Frente a La menor natural, Fa sube un semitono a Fa♯.',
   'Alterna Fa y Fa♯ sobre un bajo de La. Decide qué color te gusta más.'],
  ['Crea una respuesta','A','pentatonicMinor',5,null,[[4,7],[3,5],[3,7],[2,5],[2,8],[2,5],[3,5],[4,7]],
   'Aprende la pregunta de cuatro notas. Contesta con las cuatro siguientes y deja respirar el final.',
   'El ritmo repetido conecta dos ideas. Terminar en la tónica da sensación de cierre aunque cambies las notas intermedias.',
   'Canta la pregunta. Toca tres respuestas diferentes y repite tu favorita sin mirar el mástil.']
].map(([title,root,quality,start,filter,path,guide,why,apply]) =>
  ({title,root,quality,start,filter,path,guide,why,apply}));

export function board({root,quality,start,filter,path}, count=path?Math.max(4,...path.map(([,f])=>f-start+1)):6) {
  const scale = createNoteCollection(root,'scale',quality);
  const cells = OPEN_MIDI.flatMap((open,i)=>Array.from({length:count},(_,j)=>{
    const fret = start+j, midi = open+fret, pc = midi%12;
    const note = scale.noteByPc.get(pc);
    return {string:i+1,fret,midi,pc,name:note?.name ?? SHARP_NAMES[pc],
      interval:(pc-scale.root.pc+12)%12, visible:!!note && (!filter || filter.includes(note.interval))};
  }));
  return {scale,cells};
}

export function phrase(cells,path) {
  if (path) return path.map(([s,f])=>cells.find(c=>c.string===s && c.fret===f));
  return [...new Map(cells.filter(c=>c.visible).map(c=>[c.midi,c])).values()].sort((a,b)=>a.midi-b.midi);
}

export function correction(delta) {
  if (!delta) return 'Busca la misma altura en la cuerda indicada.';
  return (delta>0?'Sube':'Baja')+' '+Math.abs(delta)+(Math.abs(delta)===1?' semitono':' semitonos')+'. Cada traste equivale a un semitono.';
}
