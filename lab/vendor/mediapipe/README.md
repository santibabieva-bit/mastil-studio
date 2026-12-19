# MediaPipe Tasks Vision (copia local)

- Paquete `@mediapipe/tasks-vision` 1.2.3 (npm, Google), licencia Apache-2.0.
- `hand_landmarker.task` (float16/1) de storage.googleapis.com/mediapipe-models.
  SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`.
- Lo usa «Análisis de canción» para seguir la mano del guitarrista en el navegador.

**Cambio respecto al original:** `vision_bundle.mjs` enviaba métricas de uso a
Google. Aquí el envío está anulado (`send()` no hace nada). Si actualizas el
paquete, repite el cambio y comprueba que no hay peticiones externas.

No entra en el precache (unos 23 MB): el service worker lo guarda al usarlo.
