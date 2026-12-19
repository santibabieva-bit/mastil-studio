import { h } from './dom.js';

// Un objetivo pequeño por herramienta y una forma de comprobarlo con la guitarra.
export const prompts = {
  connections:'En La pentatónica menor, toca 5–8–10–8–5 en la sexta cuerda. En el traste 8 di «Do, tercera menor». Invierte el sentido y repite sin diagrama. Después cambia de cuerda.',
  navigator:'Elige La menor pentatónica. Localiza La en las cuerdas 6, 4 y 1. Aparta la vista y vuelve a tocarlas desde la más aguda.',
  cagedlayers:'Empieza por las tónicas de una forma. Añade la tríada y di en voz alta qué dos notas nuevas aparecen. Apaga la capa y reconstruye el acorde.',
  animneck:'Sigue una sola cuerda durante la primera vuelta. Antes de la segunda, canta la nota siguiente y comprueba el sonido.',
  theorymotion:'Elige un intervalo. Antes de avanzar, señala su siguiente aparición en otra cuerda y comprueba tu predicción.',
  neckgames:'Busca una única nota por todas las cuerdas antes de jugar. Cuando falles, vuelve a encontrarla sin correr.',
  blind:'Memoriza dos puntos del mástil. Tócalos con los ojos cerrados, comprueba los trastes y repite desde el otro extremo.',
  neckmap:'Elige la zona con más errores. Dedica dos minutos a tres notas vecinas y vuelve a medir esa misma zona mañana.',
  triadmotion:'Empieza con una tríada mayor en tres cuerdas vecinas a 60 BPM. Canta la fundamental antes de cada inversión. Repite con los ojos cerrados y comprueba si puedes seguir esa voz.',
  triads:'Toca una tríada mayor y baja solo la tercera un traste. Escucha el cambio a menor y localiza las dos notas que no se han movido.',
  quiz:'Explica tu respuesta antes de elegir. Después de cada error busca en la guitarra un ejemplo que puedas oír.',
  chords:'Toca el acorde cuerda por cuerda y nombra sus notas. Cambia el bajo manteniendo las otras voces y comprueba la inversión.',
  curriculum:'Escoge un objetivo pendiente y pruébalo durante cinco minutos. Vuelve a la ruta cuando puedas demostrarlo sin mirar la solución.',
  routine:'Elige una rutina corta. Antes de cada bloque decide qué escucharás para distinguir una vuelta limpia de otra con errores.',
  repertoire:'Elige una canción y aísla la transición más difícil. Toca un compás antes y uno después tres veces sin parar.',
  drills:'Empieza con un pulso cómodo y los hombros sueltos. Sube 3 BPM solo tras tres vueltas uniformes. Si aparece tensión, vuelve al tempo anterior.',
  economy:'Aísla un cambio entre dos cuerdas. Mantén la dirección de la púa al cruzar si el movimiento lo permite. Escucha si ambas notas tienen el mismo volumen.',
  chordchanges:'Busca un dedo común entre dos acordes. Alterna cuatro pulsos por acorde y comprueba que el primero de cada compás suena a tiempo.',
  reading:'Lee el ritmo de un compás con palmadas. Después nombra las alturas y toca el compás sin volver al principio si te equivocas.',
  timing:'Alterna cuatro pulsos tocados y cuatro en silencio. Comprueba si vuelves a coincidir con el clic y ajusta tu pulso interno.',
  exlib:'Elige un ejercicio breve de una sola técnica. Aprende el primer grupo de notas y repítelo en otra cuerda antes de continuar.',
  exercises:'Genera una frase corta. Tócala tres veces y modifica solo el ritmo para comprobar que recuerdas el orden de las notas.',
  audiolab:'Toca la misma nota suave y fuerte. Escucha el ataque y observa qué cambia en la señal mientras mantienes la altura.',
  recorder:'Graba ocho compases. Escucha primero el pulso y después las cuerdas que deberían estar en silencio. Corrige un solo aspecto en la siguiente toma.',
  metronome:'A 60 BPM toca una nota por clic. Mantén el pie marcando negras y alterna una vuelta de negras con otra de corcheas.',
  strum:'Mantén la mano en movimiento continuo. Haz una vuelta con cuerdas apagadas y añade el acorde cuando los silencios estén claros.',
  rhythm:'Cuenta las subdivisiones en voz alta. Da palmadas antes de tocar y comprueba que los silencios duran lo mismo en ambas vueltas.',
  vibrato:'Sostén primero una nota recta. Añade dos oscilaciones por pulso y comprueba que vuelves a la afinación inicial.',
  log:'Compara dos sesiones del mismo ejercicio. Elige para mañana un objetivo medible, como tres vueltas limpias a la misma velocidad.',
  jam:'Limita el solo a tres notas. Deja un compás de silencio entre frases y termina cada respuesta en una nota del acorde.',
  callresponse:'Canta la pregunta y responde con el mismo ritmo y otro final. Después intercambia los papeles.',
  phrasestudio:'Divide la frase en dos mitades. Memoriza el final primero y une las dos partes sin cambiar el pulso.',
  backing:'Usa dos acordes y un tempo lento. Toca solo la fundamental en cada cambio y añade la tercera en la segunda vuelta.',
  tab:'Escribe un compás que sepas tocar. Reprodúcelo y comprueba si cada nota empieza y termina donde esperabas.',
  score:'Abre una tablatura y elige dos compases. Cuenta el ritmo antes de reproducir y practica la unión entre ambos a velocidad reducida.',
  songanalysis:'Carga la tablatura y el vídeo. Alinea un ataque claro, comprueba otro más adelante y estudia dos compases. Pausa antes del cambio de posición e intenta anticipar el dedo que se mueve.',
  licks:'Canta las últimas tres notas del lick. Tócalas sin mirar y crea un comienzo nuevo que llegue al mismo final.',
  randomiser:'Toma la primera propuesta y resuélvela en dos zonas distintas. Repite la más difícil antes de pedir otra.',
  capo:'Toca un acorde al aire y mueve la cejilla dos trastes. Predice la nueva fundamental y compruébala con el afinador.',
  ear:'Canta la segunda nota antes de elegir el intervalo. Busca ambas notas en una cuerda y cuenta los semitonos.',
  earplay:'Escucha la frase completa. Cántala antes de buscar la primera nota y añade una nota de cada vez.',
  eq:'Escucha el mismo fragmento con y sin ajuste. Describe si cambia el cuerpo, la presencia o el brillo antes de identificar la banda.',
  bendlab:'Toca primero la nota de destino. Vuelve dos trastes atrás y estira hasta igualarla de oído. Comprueba la altura antes de soltar.',
  tuner:'Afina una cuerda cada vez apagando las demás. Repite la medición después de afinar las seis.',
  reference:'Busca un intervalo que te cueste. Cierra la referencia y tócalo en dos cuerdas diferentes.',
  'arpeggio-integration':'Toca el arpegio de un acorde y rellena un solo salto con una nota de paso. Escucha dónde aterriza la frase.',
  'arpeggio-techniques':'Aprende la digitación sin velocidad. Separa cada nota apagando la anterior y comprueba que no se forma un acorde accidental.',
  'melodic-rock':'Aprende dos compases y canta el motivo. Repítelo cambiando solo la articulación de la última nota.',
  'minor-soloing':'Encuentra la tercera menor y la tónica de la frase. Improvisa dos finales, uno en cada nota, y compara el reposo.',
  'major-soloing':'Localiza la tercera mayor y la quinta. Alterna ambas como destino dejando el mismo ritmo en cada frase.'
};

export function attachCoach(main, def, ctx) {
  const hint = prompts[def.id] || 'Escoge dos compases, tócalos lentamente y comprueba si puedes repetirlos de memoria.';
  const stars = ctx.storage.get('favorites', []);
  const star = h('button', { type:'button', class:'btn btn-sm btn-ghost' });
  function update() {
    const active = stars.includes(def.id);
    star.textContent = active ? '★ Favorita' : '☆ Guardar';
    star.setAttribute('aria-pressed',String(active));
  }
  star.onclick = () => {
    const i = stars.indexOf(def.id);
    if (i < 0) stars.push(def.id);
    else stars.splice(i,1);
    ctx.storage.set('favorites',stars);
    update();
  };
  update();
  const bar = h('div',{class:'lesson-bar no-print'},
    h('details',{},h('summary',{},'Cómo practicar aquí'),h('p',{},hint)), star);
  main.before(bar);
  ctx.onCleanup(()=>bar.remove());
}
