# Revisión e iteraciones

Rama: `revision/pulido-stage`

- `d4bc982` — base con los cambios locales que ya estaban en el árbol (tríadas a la octava y backing).
- `89bf0f2` — arreglos, tema claro, móvil, Inicio accionable y modo Foco/Stage.
- `c6cc031` — notas y captura de la revisión.
- `375a072` — bucle de práctica, cambios de acorde, lectura, test de nivel, buscador y carga diferida.
- `dc3ec91` — Practice OS: sesión global con cola, pausa, autoavance y resumen.
- `5584523` — la sesión arranca el quiz directamente y sube la caché a v23.
- `c0a2897` — play/stop unificado, repetir última sesión e historial en el Practice Log.
- `333e511` — editor de sesión: minutos, orden, quitar y añadir bloques.
- `efacba4` — Repertorio con cifrado y salto directo a las tríadas de la canción.
- `ed6e1f7` — smoke E2E/visual sin dependencias y job de CI antes de publicar.
- `19b5bad` — cifrado por sección, «Preparar sección» y cambios de acorde con cifrado propio.
- `3c78711` — 3D más pronunciado: perspectiva fuerte, paralaje y vista completa al entrar.
- `590d22e` — vista de guitarrista: madera, cuerdas con relieve y perspectiva natural.

`main` no se ha tocado: sigue en `e4e2391`.

## Iteración 1: pulir lo que ya había

- **Entrada rápida del Studio**: la barra lateral comprimía el panel a 42 px y lo recortaba. Ahora los paneles no se encogen (`flex: 0 0 auto`) y la entrada vuelve a verse en 1366×768, 1600×900 y 1920×1080.
- **Slider en tema claro**: se dibuja con los tokens del tema (relleno naranja + track claro) en vez del track nativo casi negro.
- **Fantasmas y marcadores**: el color fantasma pasa de `#cfc6b2` a `#9a907c` y los inlays del tema claro suben de contraste.
- **Copy**: «nota común (late)» → «(se mantiene)», «3 · A (traste 5)» → «Arranque 3 · A (traste 5)», «trastes 2–2» ahora incluye «al aire» y el botón del mapa dice «Practicar 10 puntos».
- **Inicio**: el panel «Hoy» muestra el siguiente objetivo de la Ruta y el CTA principal abre ese paso. Si es el Theory Trainer, entra con el tema correcto y la sesión ya empezada (`?topic=fretNote&start=1`).
- **Rutina guiada**: vista previa de cómo se reparte una sesión de 30 min cuando todavía no hay plan.
- **Móvil**: cabecera compacta de una línea, intro recortada, navegación con degradado y botón Foco visible. El modo Foco en apaisado ocupa toda la pantalla.

## Iteración 2: aprender más rápido e intenso

- **Bucle de práctica deliberada** en Exercise Generator y en Tríadas en movimiento: tramo A-B, 3 repeticiones limpias → +5 bpm, fallo → −10 bpm, reinicio de tempo y estado persistente. El transporte de audio acepta rango (`from`/`to`) y bucle.
- **Cambios de acorde**: herramienta nueva con dos acordes diatónicos, metrónomo, contador por botón o barra espaciadora, cambios por minuto, récord por nivel y rondas de 1 o 2 minutos. Si paras antes del 80 % del tiempo, la ronda queda incompleta y no cuenta récord.
- **Lectura a primera vista**: herramienta nueva con una frase en partitura (alphaTab), sin tablatura, y el mástil para responder nota a nota. Valida altura y octava, mide tiempo y aciertos, revela posiciones y guarda récord por nivel.
- **Test de nivel**: 8 preguntas de notas, intervalos, acordes y romanos. Con 5 aciertos se abre el nivel 2; con 7, el 3. No sustituye a las competencias: permite entrar antes sin esperar 7 días.
- **Buscador de comandos** (`Ctrl/⌘+K` o `⌕ Buscar`): herramientas, acciones (Foco, Rutina, Test de nivel) y últimos usos, navegable con teclado.
- **Carga diferida**: las 42 herramientas se cargan por ruta desde `manifest.js`. Inicio pasa de **1,3 MB / 115 peticiones** a **~257 KB / 23 peticiones** en la primera visita.
- **Tempo compartido**: Exercise Generator, Tríadas en movimiento, Biblioteca y Licks recuerdan el tempo en la sesión del Lab, no solo en su propia clave.
- **Stage 3D / vista de guitarrista**: botón `3D` en el modo Foco (o tecla 3). El mástil es un cristal oscuro translúcido tumbado hacia atrás con perspectiva real (`perspective()` + `rotateX(50°)`; ajustable con `--pitch`, `--depth` y `--stretch`): los trastes convergen hacia un punto de fuga en el eje de simetría, las cuerdas son horizontales y se juntan al alejarse. Las notas son esferas de cristal translúcidas con brillo que flotan sobre las cuerdas y miran de frente (se contra-deforman con `--squash`); la perspectiva las hace mayores en las cuerdas graves, más cercanas. Fondo espacial con estrellas, sin paralaje. Al entrar en 3D se detiene el seguimiento automático y se vuelve a la vista completa si había mucho zoom; respeta `prefers-reduced-motion`.

![Vista de guitarrista en el modo Foco](revision-3d-player.png)

## Iteración 3: Practice OS

- **Sesión global** arrancable desde Inicio («▶ Empezar sesión») o desde el plan de la Rutina («▶ Empezar sesión»): 5 bloques de calentamiento, técnica, dos objetivos de la Ruta y oído.
- **Barra fija** con bloque, tiempo restante, progreso, pausa/reanudar, «✓ Hecho», «Ir al bloque» y terminar. Sobrevive a los cambios de herramienta y a recargar la página.
- **Autoavance**: al agotarse el tiempo del bloque avisa y pasa al siguiente a los 3 s, con opción «Quedarme». El bloque actual se puede terminar antes.
- **Resumen final** con bloques hechos, tiempo planificado y tiempo real por bloque, y opción de repetir la sesión. Se guarda en `session-history`.
- **Estado puro** en `core/sessionState.js` con pausa que congela el reloj, saltos que no cuentan y restauración defensiva; pruebas propias.
- **Play/stop unificado**: la barra detecta el botón principal de la herramienta activa y lo pulsa, sin que cada herramienta tenga que registrarse. Funciona en metrónomo, drills, ejercicios, tríadas, mástil animado, jam, backing, licks, strum, vibrato, pregunta-respuesta y estudio de frases.
- **Última sesión**: Inicio ofrece «Repetir la última» con los mismos bloques; el Practice Log muestra las sesiones guiadas con bloques hechos y tiempo real.
- **Editor de sesión**: antes de arrancar se pueden ajustar minutos (1–30), quitar, reordenar y añadir bloques desde un catálogo (calentamiento, técnica, teoría, oído, lectura, cambios, jam, repertorio). El total se recalcula y no deja arrancar una sesión vacía.
- **Repertorio → práctica**: cada canción y cada sección admiten un cifrado. La app deduce la tonalidad probable (C mayor 4/4, A menor 4/4…) y un botón abre **«Las tríadas de tu canción»** en Tríadas en movimiento con ese cifrado, listo para conducir voces. **Preparar sección** crea una mini-sesión de 15 min con metrónomo al tempo siguiente, tríadas de la sección, cambios de acorde de la sección y la sección completa a tempo.
- **Cambios de acorde con cifrado propio**: además de las parejas diatónicas, acepta `C G Am F` y usa esos acordes, lo que conecta la herramienta con el repertorio.

## Iteración 4: E2E/visual

- **`npm run smoke`** ([scripts/smoke.mjs](../scripts/smoke.mjs)): arranca o reutiliza el servidor y Chrome/Edge por CDP, recorre **Inicio + 42 herramientas** y una muestra de **7 rutas en 390 px**. Comprueba título/contenido, tarjetas de Inicio, desborde horizontal y errores de consola/excepciones.
- Guarda **capturas** de las rutas clave y un `report.json` en `.qa/smoke/`; devuelve código 1 si algo falla.
- Sin dependencias nuevas: usa `WebSocket` nativo (Node 22+) y Chrome headless. En GitHub Actions se ejecuta como job **smoke** y bloquea el despliegue si falla.
- Resultado actual: **50/50 comprobaciones**.

## Modo Foco / Stage

- Botón `⤢ Foco` en cualquier herramienta con mástil y atajo **F**.
- Mueve el tablero real al escenario: la animación, la mano y las notas siguen funcionando.
- Cámara sobre las notas **y la zona activa** (no solo las notas), con un máximo de 2× para no perder el contexto.
- Zoom con rueda, pellizco o botones; paneo arrastrando; `0` centra; flechas mueven; doble clic acerca.
- HUD con acorde y paso actual en Tríadas en movimiento, y control de reproducción (espacio).
- En Tríadas en movimiento la cámara **sigue el cambio de acorde**; si mueves la vista, se desactiva sola.
- Cierra con Esc o ✕, restaura el tablero y el `viewBox` original, y deja el fondo inerte mientras está abierto.

![Modo Foco en Tríadas en movimiento](revision-foco.png)

## Cómo probarlo

```bash
git checkout revision/pulido-stage
npm start
```

- Studio: `http://127.0.0.1:4173/index.html` (la entrada rápida debe verse sin hacer scroll).
- Inicio: `http://127.0.0.1:4173/lab/` (el CTA debe abrir el quiz ya iniciado).
- Foco: cualquier herramienta con mástil → `⤢ Foco` o tecla **F**; dentro, `3D` o tecla 3.
- Bucle: Exercise Generator o Tríadas en movimiento → «Repetir tramo» → «✓ Limpia» tres veces.
- Cambios: `#/chordchanges` → Empezar → «Cuenta un cambio» o espacio.
- Lectura: `#/reading` → pulsa la nota en el mástil.
- Test de nivel: `#/curriculum` → «Hacer el test».
- Buscador: `Ctrl/⌘+K`.
- Móvil: 390×844 para la cabecera; apaisado para el modo Foco.
- Pruebas: `npm test` (317/317).

## Lo que queda

1. **Test E2E/visual** de las 42 rutas en 390/768/1440 y claro/oscuro.
2. **Medición por micrófono** con guitarra real y calibración.
3. **Muestras de guitarra** y un amp/cab sencillo: el sonido es el eslabón más débil.
4. **Repertorio con canción → ejercicio**: importar una canción, dividir secciones y generar el drill del pasaje que falla.
5. **Ajuste fino de la sesión**: recordar la última sesión en Inicio y permitir reordenar o quitar bloques antes de empezar.
