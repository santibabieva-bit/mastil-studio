# Guitarist.tools 2.30.1 aplicado a Mástil Lab

16 de diciembre de 2026 · Revisión del [README de la etiqueta](https://github.com/Guitarist-Tools/guitarist.tools/blob/v2.30.1/README.md), las [notas de versión](https://github.com/Guitarist-Tools/guitarist.tools/releases/tag/v2.30.1) y el código local. No se instaló el programa ni se midió su latencia.

## Qué merece la pena adoptar

La principal oportunidad es conservar el contexto de práctica al pasar de la partitura a la grabación. Hoy el [visor de cursos](../lab/js/tools/tabsection.js) guarda el ejercicio seleccionado, [Análisis de canción](../lab/js/tools/songanalysis.js) permite anclar compases al vídeo y [Separar pistas](../lab/js/tools/stems.js) ofrece mezcla y ensayo. El usuario debe preparar cada herramienta por separado.

En Guitarist.tools, Songs Studio reúne separación local en seis pistas, detección del pulso, tablatura sincronizada, bucles y grabación de vídeo. Es una función de escritorio con instalación adicional del motor de extracción. El navegador cubre la edición, las rutinas, las estadísticas y el diseño de sonidos. Esta división permite ofrecer práctica inmediata y reservar los procesos pesados para quien los necesite.

## Propuesta para probar con Molly Miller

1. **Guardar un fragmento.** Asociar inicio, fin, velocidad y cuenta previa al curso y al identificador de la entrada. Dos días pueden compartir exactamente el mismo MusicXML y requerir objetivos distintos. Usar la huella del archivo para detectar cambios en la partitura. Véase el [estudio de Soundslice](ESTUDIO-SOUNDSLICE.md).
2. **Vincular una toma.** Ofrecer los vídeos de la misma lección como candidatos. Confirmar cuál corresponde al ejercicio y cuál al Play-Along. Guardar las anclas por toma y ejercicio, con una marca por aparición cuando se repite un compás. El nombre del archivo por sí solo resulta ambiguo.
3. **Añadir la mezcla.** Reutilizar [practiceTransport](../lab/js/tools/stemPractice.js) y [startStems](../lab/js/audio/stemTempo.js). Si se reproduce una toma real, usar su tiempo como referencia del cursor y del mástil. Silenciar el sintetizador de la partitura para evitar duplicar la guitarra. Solo reutilizar la sincronía si las pistas proceden de esa toma y conservan su alineación.
4. **Validar con dos días y una pieza.** Guardar bucles distintos sobre dos versiones idénticas, recargar, cambiar de nivel y volver. Ensayar una pieza con repetición al 75 % y al 100 %. Tras diez vueltas comprobar el inicio del bucle, el cursor y el cambio de mezcla. Sin vídeo disponible debe seguir funcionando la partitura.

## Audio en directo e importación

Rig Builder combina modelos NAM, respuestas a impulsos de pantallas y pedales. El procesamiento en directo usa audio nativo en escritorio. La mejora de búfer de esta versión corresponde a CoreAudio en macOS. Para nuestro equipo Windows convendría medir primero la latencia de ida y vuelta con WASAPI, la carga y los cortes con una interfaz real, antes de decidir si compensa mantener una aplicación de escritorio.

La importación de escaneos en Guitarist.tools puede enviar imágenes a un proveedor externo con clave del usuario. Para este curso ya hay MusicXML con cuerdas y trastes. La lectura directa evita ese envío, el coste y los errores de reconocimiento. Dejaría el reconocimiento óptico para lecciones que solo tengan imágenes o PDF escaneado.

Estas mejoras son propuestas. La integración actual del curso usa las partituras locales y el reproductor de Mástil Lab.
