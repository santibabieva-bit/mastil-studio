# Soundslice aplicado a Mástil Lab

16 de diciembre de 2026 · Revisión de la documentación oficial y del código local. Las propuestas siguientes son de diseño. No se han probado en una cuenta de pago ni implementado en el reproductor.

## Qué haría primero

**Guardar y recuperar un fragmento musical dentro de cada ejercicio.** Para el curso de Molly Miller, el objetivo sería seleccionar dos compases de un cambio de forma CAGED, guardarlos como «Cambio de C a A», practicar a velocidad creciente y retomarlos al día siguiente con el mismo mástil y la misma pista. Esto ya aporta valor con la partitura sola, antes de sincronizar el vídeo.

En la carpeta del curso hay 421 archivos MusicXML y 593 MP4. Varios XML se llaman `MusicXML.musicxml` o `Play-Along - MusicXML.musicxml`. El recuento no establece correspondencias entre medios, ni implica 421 ejercicios únicos.

## Prioridades y pruebas de aceptación

### 1. Guardar fragmentos por ejercicio y por vuelta

[Soundslice permite guardar bucles como fragmentos](https://www.soundslice.com/help/en/player/basic/302/clips/), añadir indicaciones y recuperar la presentación de la partitura. La creación de fragmentos privados depende del plan o del acceso al material.

En el Lab, [el visor de cursos](../lab/js/tools/tabsection.js) usa [el controlador de partituras](../lab/js/ui/score.js), que ya permite delimitar un intervalo en ticks, activar el bucle y ajustar la velocidad. [La práctica con pistas separadas](../lab/js/tools/stemPractice.js) ya guarda bucles con nombre en segundos. Conviene reutilizar los controles y guardar los límites musicales del fragmento en ticks de reproducción, con las repeticiones desplegadas.

- Identificar la partitura por un ID estable de catálogo y versión. Para archivos sueltos, usar una huella del contenido. Guardar además nombre, pista, velocidad, vista y límites. No almacenar el vídeo en el registro.
- Separar los datos de la partitura de los del vídeo. [Análisis de canción](../lab/js/tools/songanalysis.js) usa el nombre del archivo de partitura como clave. Dos lecciones con el mismo nombre pueden compartir anclas por error. Asociar la sincronía a la pareja partitura–grabación y conservar las claves antiguas durante la migración.
- **Prueba:** guardar la segunda vuelta de dos compases, abrir otra lección con el mismo nombre de archivo, recargar y volver. Debe sonar solo la segunda vuelta original sin mezclar los dos proyectos.

### 2. Un solo entrenamiento de velocidad para partitura, vídeo y pistas

[El entrenador de Soundslice](https://www.soundslice.com/help/en/player/basic/286/speed-training/) permite fijar velocidad inicial, objetivo, incremento y número de vueltas por escalón. Usa porcentajes en grabaciones y BPM en reproducción sintética.

El Lab ya tiene subida progresiva en [Audio Lab](../lab/js/tools/audiolab.js) y en [la práctica multipista](../lab/js/tools/stemPractice.js), donde el incremento actual es de cinco puntos porcentuales hasta el 100 %. Extraería la regla de progresión a una función común. Cada reproductor seguiría notificando sus propias vueltas y aplicando su velocidad. Para partituras con cambios de tempo, mantener el porcentaje y mostrar los BPM del compás activo.

- **Prueba:** al elegir 70–80 %, incremento de cinco puntos y dos vueltas por nivel, deben sonar 70, 70, 75, 75, 80 y 80 %. Una pausa o un salto manual no cuenta como vuelta. Al terminar, ofrecer repetir o guardar el resultado.

### 3. Marcar los compases mientras suena el vídeo

Soundslice permite [marcar cada primer pulso pulsando T y arrastrar marcas](https://www.soundslice.com/help/en/creating/syncing/171/adding-syncpoints/). La numeración sigue el orden interpretado, incluidas las repeticiones. [El editor de sincronía](https://www.soundslice.com/help/en/creating/syncing/170/navigating/) muestra una forma de onda ampliable cuando está disponible.

El Lab ya [interpola en ambos sentidos y rechaza anclas desordenadas](../lab/js/core/videosync.js). [Análisis de canción](../lab/js/tools/songanalysis.js) ya distingue compás y vuelta. Añadiría un botón «Marcar y avanzar» con atajo, deshacer y ajuste fino. La forma de onda puede añadirse después. El marcado debe funcionar incluso si no se puede decodificar el audio por separado.

- **Prueba:** marcar la entrada tras una explicación hablada, una repetición y un cambio de tempo. Al saltar desde la partitura a cada vuelta, el vídeo debe ir al instante correspondiente. Deshacer debe restaurar el mapa anterior.

### 4. Compartir la sincronía entre la mezcla y sus pistas

[Soundslice utiliza las marcas de la grabación principal para todas las pistas alineadas](https://www.soundslice.com/help/en/creating/recordings/320/multitrack-stems/). Una pista puede terminar antes que la mezcla.

En el Lab, vincular las salidas de [Separar pistas](../lab/js/tools/stems.js) con su grabación de origen. Convertir los límites del fragmento de ticks a milisegundos de partitura y después a segundos de grabación mediante `scoreToVideo`. Si el vídeo tiene una introducción distinta o es otra toma, requiere su propia sincronización. No inferirla del título.

- **Prueba:** al silenciar la guitarra en mitad de una vuelta, el cursor y el mástil deben continuar sin reiniciarse. Una pista más corta debe quedar en silencio hasta la siguiente vuelta.

## Alcance recomendado

Empezaría por las dos primeras mejoras en el visor compartido. Benefician a los cursos existentes y se pueden validar con dos partituras de nombres iguales y una con repeticiones. Reservaría la sincronización de vídeo y la mezcla para una segunda fase con una toma cuya correspondencia esté comprobada. El [catálogo de funciones de Soundslice](https://www.soundslice.com/features/) sirve como referencia de interacción, sin introducir dependencia de sus servicios.
