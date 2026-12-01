# Revisión y primera iteración

Rama: `revision/pulido-stage`

- `d4bc982` — base con los cambios locales que ya estaban en el árbol (tríadas a la octava y backing). Se conservaron para no mezclarlos con la revisión.
- `89bf0f2` — arreglos, tema claro, móvil, Inicio accionable y modo Foco/Stage.

`main` no se ha tocado: sigue en `e4e2391`.

## Qué se ha cambiado

### Arreglos de producto

- **Entrada rápida del Studio**: la barra lateral comprimía el panel a 42 px y lo recortaba. Ahora los paneles no se encogen (`flex: 0 0 auto`) y la entrada vuelve a verse en 1366×768, 1600×900 y 1920×1080.
- **Slider en tema claro**: se dibuja con los tokens del tema (relleno naranja + track claro) en vez del track nativo casi negro.
- **Fantasmas y marcadores**: el color fantasma pasa de `#cfc6b2` a `#9a907c` y los inlays del tema claro suben de contraste.
- **Copy**: «nota común (late)» → «(se mantiene)», «3 · A (traste 5)» → «Arranque 3 · A (traste 5)», «trastes 2–2» ahora incluye «al aire» y el botón del mapa dice «Practicar 10 puntos».
- **Inicio**: el panel «Hoy» muestra el siguiente objetivo de la Ruta y el CTA principal abre ese paso. Si es el Theory Trainer, entra con el tema correcto y la sesión ya empezada (`?topic=fretNote&start=1`).
- **Rutina guiada**: vista previa de cómo se reparte una sesión de 30 min cuando todavía no hay plan.
- **Móvil**: cabecera compacta de una línea, intro recortada, navegación con degradado y botón Foco visible. El modo Foco en apaisado ocupa toda la pantalla.

### Modo Foco / Stage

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
- Foco: cualquier herramienta con mástil → `⤢ Foco` o tecla **F**.
- Móvil: 390×844 para la cabecera; apaisado para el modo Foco.
- Pruebas: `npm test` (296/296).

## Lo que queda de la revisión

No entra en esta iteración, pero es el orden que yo seguiría:

1. **Bucle de práctica deliberada** en biblioteca/tríadas/licks: seleccionar compás, repetir, subir 5 bpm tras 3 repeticiones limpias, grabar y comparar.
2. **Transporte global** y cola de sesión: que las 40 herramientas compartan tempo, tonalidad y reproducción.
3. **Lectura a primera vista** y **cambios de acorde**: los dos huecos pedagógicos más grandes.
4. **Diagnóstico inicial y test-out** para que la Ruta no bloquee a quien ya sabe.
5. **Carga diferida por ruta** y buscador de herramientas (hoy Inicio carga las 40 y pesa ~1,3 MB).
6. **Test E2E/visual** de las 40 rutas en 390/768/1440 y claro/oscuro.
